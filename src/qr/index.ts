import qrcodegen from '@ribpay/qr-code-generator'

const { QrCode, QrSegment } = qrcodegen

export const QUIET_ZONE = 4
// Version 40-H holds 1,276 data codewords. Reserve 12 bits for UTF-8 ECI
// and 20 bits for the byte-mode indicator and length, even for ASCII input.
export const MAX_BYTES = 1272

export interface QrMatrix {
  readonly version: number
  readonly size: number
  /** Row-major, 1 for dark modules. The quiet zone is outside this grid. */
  readonly modules: Uint8Array
  /** Row-major, 1 where the renderer must preserve the function pattern. */
  readonly reserved: Uint8Array
}

// Along each axis, the first and last alignment centers are fixed. The
// interior centers step backwards from the last, with a special pitch at v32.
function alignmentCenters(version: number, size: number) {
  if (version === 1) return []
  const intervals = Math.floor(version / 7) + 1
  const pitch = version === 32 ? 26 : 2 * Math.ceil((size - 13) / (2 * intervals))
  const centers = [6]
  for (let i = intervals - 1; i >= 0; i--) {
    centers.push(size - 7 - i * pitch)
  }
  return centers
}

function functionMask(version: number, size: number) {
  const mask = new Uint8Array(size * size)
  function mark(x: number, y: number, width: number, height: number) {
    for (let row = y; row < y + height; row++) {
      const start = row * size + x
      mask.fill(1, start, start + width)
    }
  }

  // Finders, separators, format information and the fixed dark module.
  mark(0, 0, 9, 9)
  mark(size - 8, 0, 8, 9)
  mark(0, size - 8, 9, 8)
  mark(0, 6, size, 1)
  mark(6, 0, 1, size)
  if (version >= 7) {
    mark(size - 11, 0, 3, 6)
    mark(0, size - 11, 6, 3)
  }

  const centers = alignmentCenters(version, size)
  for (const y of centers) {
    for (const x of centers) {
      // Skip the three finders, but include alignments on the timing lines.
      if (y === 6 && (x === 6 || x === size - 7)) continue
      if (x === 6 && y === size - 7) continue
      mark(x - 2, y - 2, 5, 5)
    }
  }
  return mask
}

export function qrBytes(text: string): Uint8Array | undefined {
  if (!text.length || text.length > MAX_BYTES || /[\uD800-\uDFFF]/u.test(text)) {
    return undefined
  }
  const bytes = new TextEncoder().encode(text)
  return bytes.length <= MAX_BYTES ? bytes : undefined
}

export function encodeQr(text: string, minVersion = 22): QrMatrix {
  if (!Number.isInteger(minVersion) || minVersion < 1 || minVersion > 40) {
    throw new RangeError('QR version must be an integer between 1 and 40')
  }
  const bytes = qrBytes(text)
  if (!bytes) throw new RangeError('Invalid QR input')
  const payload = QrSegment.makeBytes(Array.from(bytes))
  const segments = bytes.length === text.length ? [payload] : [QrSegment.makeEci(26), payload]
  // Let the encoder choose the lowest-penalty mask. Never edit data or parity.
  const qr = QrCode.encodeSegments(segments, QrCode.Ecc.HIGH, minVersion)
  return matrixOf(qr)
}

export function matrixOf(qr: qrcodegen.QrCode): QrMatrix {
  const { size, version } = qr
  const modules = new Uint8Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      modules[y * size + x] = Number(qr.getModule(x, y))
    }
  }
  return { version, size, modules, reserved: functionMask(version, size) }
}
