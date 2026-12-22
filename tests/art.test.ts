import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Resvg } from '@resvg/resvg-js'
import qrcodegen from '@ribpay/qr-code-generator'
import jsQR from 'jsqr'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import { glyphMask } from '../src/glyph.ts'
import { ArtError, encodeArt } from '../src/qr/art.ts'
import { QUIET_ZONE, type QrMatrix } from '../src/qr/index.ts'
import { renderSvg } from '../src/render.ts'
import { glyph } from './glyph-fixture.ts'

const wasm = new URL(import.meta.resolve('zxing-wasm/reader/zxing_reader.wasm'))
prepareZXingModule({ overrides: { wasmBinary: Uint8Array.from(readFileSync(wasm)).buffer } })

function checkBinaryImage(qr: QrMatrix, pixels: Uint8ClampedArray, width: number) {
  const pitch = width / (qr.size + 2 * QUIET_ZONE)
  assert.ok(QUIET_ZONE >= 4 && Number.isInteger(pitch))
  for (let y = 0; y < width; y++) {
    const row = Math.floor(y / pitch) - QUIET_ZONE
    for (let x = 0; x < width; x++) {
      const col = Math.floor(x / pitch) - QUIET_ZONE
      const inside = row >= 0 && col >= 0 && row < qr.size && col < qr.size
      const expected = inside && qr.modules[row * qr.size + col] ? 0 : 255
      const i = (y * width + x) * 4
      if (
        pixels[i] !== expected ||
        pixels[i + 1] !== expected ||
        pixels[i + 2] !== expected ||
        pixels[i + 3] !== 255
      ) {
        assert.fail(`Unexpected pixel at ${x},${y}`)
      }
    }
  }
}

// A valid but arbitrary numeric fragment would decode and still lose the glyph.
function strokeDensity(qr: QrMatrix) {
  const mask = glyphMask(qr.size, glyph)
  const density = (inside: boolean) => {
    const cells = qr.modules.filter((_, i) => !qr.reserved[i] && mask[i] > 124 === inside)
    return cells.reduce((sum, bit) => sum + bit, 0) / cells.length
  }
  return { inside: density(true), outside: density(false) }
}

async function decodeImage(qr: QrMatrix, width?: number) {
  const image = new Resvg(renderSvg(qr), {
    font: { loadSystemFonts: false },
    fitTo: width ? { mode: 'width', value: width } : { mode: 'original' },
  }).render()
  if (width) assert.equal(image.width, width)
  assert.equal(image.width, image.height)
  const pixels = new Uint8ClampedArray(image.pixels)
  checkBinaryImage(qr, pixels, image.width)

  const results = await readBarcodes(image.asPng(), { formats: ['QRCode'], textMode: 'Plain' })
  assert.equal(results.length, 1)
  const { text, extra } = results[0]
  const metadata = JSON.parse(extra)
  assert.equal(metadata.ECLevel, 'L')
  assert.equal(metadata.UEC, 1)
  const decoded = jsQR(pixels, image.width, image.height, { inversionAttempts: 'dontInvert' })
  assert.ok(decoded, 'jsQR could not decode the image')
  assert.equal(decoded.data, text)
  return decoded
}

const longest = 'https://example.org/'.padEnd(120, 'a')
const longestUtf8 = 'https://example.org/' + '𰻞'.repeat(25)
const urls = {
  HTTPS: 'https://example.com/',
  HTTP: 'http://a.co',
  query: 'https://example.org/find?q=%23%20&next=a%2Fb&page=23',
  'Japanese domain': 'https://例.jp/',
  'Japanese path': 'https://example.org/𰻞',
  '120 ASCII bytes': longest,
  '120 UTF-8 bytes': longestUtf8,
}

for (const [label, url] of Object.entries(urls)) {
  test(`art / ${label} renders the exact QR for the URL and numeric fragment`, async () => {
    const qr = encodeArt(url)
    const { inside, outside } = strokeDensity(qr)
    assert.ok(inside - outside > 0.2, 'Insufficient 𰻞 stroke contrast')
    const decoded = await decodeImage(qr)
    const text = decoded.data
    const prefix = url + '#'
    assert.ok(text.startsWith(prefix))
    assert.match(text.slice(prefix.length), /^[0-9]+$/)

    // Up to four digits may be included in the byte segment for alignment.
    const prefixLength = Buffer.byteLength(prefix)
    const utf8 = prefixLength !== prefix.length
    const chunks = decoded.chunks.slice()
    if (utf8) assert.deepEqual(chunks.shift(), { type: 'eci', assignmentNumber: 26 })
    assert.deepEqual(
      chunks.map(c => c.type),
      ['byte', 'numeric']
    )
    const [head, body] = chunks
    assert.ok('bytes' in head && 'text' in body)
    const count = head.bytes.length - prefixLength
    assert.ok(count >= 0 && count <= 4)
    assert.equal(body.text, text.slice(prefix.length + count))

    // Regenerate from the actual segment boundary reported by the decoder.
    const { QrCode, QrSegment } = qrcodegen
    const reference = QrCode.encodeSegments(
      [
        ...(utf8 ? [QrSegment.makeEci(26)] : []),
        QrSegment.makeBytes(head.bytes),
        QrSegment.makeNumeric(body.text),
      ],
      QrCode.Ecc.LOW,
      qr.version,
      qr.version,
      -1,
      false
    )
    assert.equal(qr.size, reference.size)
    assert.equal(qr.modules.length, qr.size ** 2)
    for (let i = 0; i < qr.modules.length; i++) {
      assert.equal(qr.modules[i], Number(reference.getModule(i % qr.size, Math.floor(i / qr.size))))
    }
  })
}

test('art / sample retains clear strokes and decodes at three pixels per module', async () => {
  const qr = encodeArt(urls.HTTPS)
  const { inside, outside } = strokeDensity(qr)
  assert.ok(outside <= 0.22, `Too much ink outside 𰻞: ${outside}`)
  assert.ok(inside >= 0.65, `Too little ink inside 𰻞: ${inside}`)
  const preview = await decodeImage(qr, (qr.size + 2 * QUIET_ZONE) * 3)
  assert.match(preview.data, /^https:\/\/example\.com\/#\d+$/)
})

test('art rejects malformed, ambiguous and oversized URLs', () => {
  for (const url of [
    '',
    'example.org',
    'https://',
    'https://[invalid',
    'ftp://example.org/',
    'javascript:alert(1)',
    'https://example.org/#',
    'https://example.org/#section',
    'https://example.org/a b',
    ' https://example.org/',
    'https://example.org/\n',
    'https://example.org/a\\b',
    'https:///example.org',
    'https://example.org/\u3000',
    'https://example.org/\uD800',
    'https://user@example.org/',
    'https://user:pass@example.org/',
    'https://:pass@example.org/',
    longest + 'a',
    longestUtf8 + 'a',
  ]) {
    assert.throws(() => encodeArt(url), ArtError, `Expected ArtError for ${JSON.stringify(url)}`)
  }
})
