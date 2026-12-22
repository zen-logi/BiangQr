const samples = 4
const viewBoxSize = 1000

// Only one glyph is active. Keep its masks across changes to the QR payload.
let cached: { svg: string; path: Path2D; masks: Map<number, Uint8Array> } | undefined

/** Row-major ink coverage (0–255). Treat the returned, cached mask as read-only. */
export function glyphMask(size: number, glyphSvg: string): Uint8Array {
  if (!Number.isInteger(size) || size <= 0) throw new RangeError('Invalid glyph size')

  if (cached?.svg !== glyphSvg) {
    // The bundled SVG has one untransformed path in a 1000-unit square.
    const d = /<path\b[^>]*\sd=["']([^"']+)["']/.exec(glyphSvg)?.[1]
    if (!d) throw new Error('Missing glyph outline')
    cached = { svg: glyphSvg, path: new Path2D(d), masks: new Map() }
  }
  const previous = cached.masks.get(size)
  if (previous) return previous

  const canvas = document.createElement('canvas')
  const side = size * samples
  canvas.width = canvas.height = side
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable')
  ctx.scale(side / viewBoxSize, side / viewBoxSize)
  ctx.fill(cached.path)

  // Average the alpha of each 4×4 block so thin strokes survive grid sampling.
  const { data } = ctx.getImageData(0, 0, side, side)
  const mask = new Uint8Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let alpha = 0
      for (let dy = 0; dy < samples; dy++) {
        const offset = ((y * samples + dy) * side + x * samples) * 4 + 3
        for (let dx = 0; dx < samples; dx++) alpha += data[offset + dx * 4]
      }
      mask[y * size + x] = Math.round(alpha / (samples * samples))
    }
  }
  cached.masks.set(size, mask)
  return mask
}
