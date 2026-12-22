import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Image } from '@napi-rs/canvas'
import { Resvg } from '@resvg/resvg-js'
import jsQR from 'jsqr'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import { svgBlob, toPng } from '../src/export.ts'
import { encodeQr, MAX_BYTES, QUIET_ZONE, type QrMatrix } from '../src/qr/index.ts'
import { renderSvg } from '../src/render.ts'
import { glyph } from './glyph-fixture.ts'

// Use the local decoder binary. Tests must work without a CDN.
const wasm = new URL(import.meta.resolve('zxing-wasm/reader/zxing_reader.wasm'))
prepareZXingModule({ overrides: { wasmBinary: Uint8Array.from(readFileSync(wasm)).buffer } })

function rasterize(svg: string, width: number, original: boolean) {
  const image = new Resvg(svg, {
    font: { loadSystemFonts: false },
    fitTo: original ? { mode: 'original' } : { mode: 'width', value: width },
  }).render()
  assert.equal(image.width, width)
  assert.equal(image.height, width)
  return image
}

// A decode alone can hide damaged cells if the reader corrects the errors.
function checkModules(qr: QrMatrix, pixels: Uint8ClampedArray, pitch: number) {
  assert.ok(QUIET_ZONE >= 4)
  const width = (qr.size + 2 * QUIET_ZONE) * pitch
  const colors = new Uint32Array(pixels.buffer)
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x
      const origin = pixel - (y % pitch) * width - (x % pitch)
      if (colors[pixel] !== colors[origin]) assert.fail(`Partial cell at ${x},${y}`)
      if (pixel !== origin) continue
      const i = pixel * 4
      const r = pixels[i],
        g = pixels[i + 1],
        b = pixels[i + 2]
      if (pixels[i + 3] !== 255) assert.fail(`Transparency at ${x},${y}`)
      const col = Math.floor(x / pitch) - QUIET_ZONE
      const row = Math.floor(y / pitch) - QUIET_ZONE
      if (col < 0 || row < 0 || col >= qr.size || row >= qr.size) {
        if (r + g + b !== 765) assert.fail(`Mark in quiet zone at ${x},${y}`)
        continue
      }
      const dark = qr.modules[row * qr.size + col] === 1
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
      if (luma < 128 !== dark || r < 128 !== dark) {
        assert.fail(`Changed module at ${col},${row} (RGB ${r},${g},${b})`)
      }
    }
  }
}

const examples = {
  'short URL': 'https://example.com/',
  'Japanese, emoji and whitespace': '  𰻞𰻞麺 🍜\n香りと辛さ  ',
  'long URL': 'https://example.org/search?q=' + 'mix-%20_012345abc'.repeat(28) + '&page=2#top',
  'maximum UTF-8 length': '𰻞'.repeat(MAX_BYTES / 4),
}

test('Canvas PNG download decodes to the initial sample', async t => {
  Object.assign(globalThis, { Image })
  const text = '𰻞𰻞麺'
  const svg = svgBlob(renderSvg(encodeQr(text), glyph, 'rouge'))
  // Native Canvas supports data URLs but cannot resolve Node blob URLs.
  const data = Buffer.from(await svg.arrayBuffer()).toString('base64')
  t.mock.method(URL, 'createObjectURL', () => 'data:image/svg+xml;base64,' + data)
  const png = await toPng(svg)
  assert.equal(png.type, 'image/png')
  const [result] = await readBarcodes(png, { formats: ['QRCode'], textMode: 'Plain' })
  assert.equal(result?.text, text)
})

for (const style of ['ink', 'indigo', 'rouge', 'plain'] as const) {
  for (const [label, text] of Object.entries(examples)) {
    test(`${style} / ${label} preserves every cell and round-trips at two sizes`, async () => {
      const qr = encodeQr(text)
      const svg = renderSvg(qr, glyph, style)
      for (const pitch of [8, 3]) {
        const width = (qr.size + 2 * QUIET_ZONE) * pitch
        const image = rasterize(svg, width, pitch === 8)
        const pixels = new Uint8ClampedArray(image.pixels)
        checkModules(qr, pixels, pitch)

        const results = await readBarcodes(image.asPng(), {
          formats: ['QRCode'],
          textMode: 'Plain',
        })
        assert.equal(results.length, 1, `ZXing at ${width}px`)
        assert.equal(results[0].text, text)
        const metadata = JSON.parse(results[0].extra)
        assert.equal(metadata.ECLevel, 'H')
        assert.equal(metadata.UEC, 1, `ZXing needed error correction at ${width}px`)

        const decoded = jsQR(pixels, width, width, { inversionAttempts: 'dontInvert' })
        assert.equal(decoded?.data, text, `jsQR at ${width}px`)
      }
    })
  }
}
