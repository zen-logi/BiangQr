import qrcodegen from '@ribpay/qr-code-generator'
import { matrixOf, type QrMatrix } from './index.ts'
import strokes from './strokes.json'

const { QrCode, QrSegment } = qrcodegen
const version = 19
const referenceLength = 20 // "https://example.com/" in bytes
const maxBytes = 120

export class ArtError extends Error {}

/** The numeric fragment that shapes the artwork is part of the decoded URL. */
export function encodeArt(url: string): QrMatrix {
  if (url.includes('#')) {
    throw new ArtError('「#」を含まないURLを入力してください。')
  }
  const invalid = '有効なHTTPまたはHTTPSのURLを入力してください。'
  if (!/^https?:\/\/[^/\\?#]/i.test(url) || /[\s\\\x00-\x1f\x7f\uD800-\uDFFF]/u.test(url)) {
    throw new ArtError(invalid)
  }
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new ArtError(invalid)
  }
  if (parsed.username || parsed.password) {
    throw new ArtError('ユーザー名やパスワードを含むURLは使えません。')
  }
  const bytes = new TextEncoder().encode(url)
  if (bytes.length > maxBytes) {
    throw new ArtError(`URLはUTF-8で${maxBytes}バイト以内にしてください。`)
  }

  // Keep the numeric suffix on the same bit positions as the reference symbol.
  // Five bytes occupy the same 40 bits as four triples of decimal digits.
  // A UTF-8 ECI adds 12 bits, so align that case one byte past a multiple of 5.
  const utf8 = bytes.length !== url.length
  const pad = (5 + Number(utf8) - (bytes.length % 5)) % 5
  const deltaBits = 8 * (bytes.length + pad - referenceLength) + (utf8 ? 12 : 0)
  const skip = 3 * (deltaBits / 10)
  const head = QrSegment.makeBytes([...bytes, 35, ...Array<number>(pad).fill(48)]) // # and 0s
  const prefix = utf8 ? [QrSegment.makeEci(26), head] : [head]

  // Both artworks were designed for mask 6. A different URL changes the
  // penalties. Only accept an artwork when the encoder independently picks it.
  for (const template of strokes) {
    const digits = skip < 0 ? '0'.repeat(-skip) + template : template.slice(skip)
    const segments = [...prefix, QrSegment.makeNumeric(digits)]
    const qr = QrCode.encodeSegments(segments, QrCode.Ecc.LOW, version, version, -1, false)
    if (qr.mask === 6) return matrixOf(qr)
  }
  throw new ArtError('字形を作れません。別のURLをお試しください。')
}
