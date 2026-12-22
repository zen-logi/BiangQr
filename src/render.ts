import { glyphMask } from './glyph.ts'
import { QUIET_ZONE, type QrMatrix } from './qr/index.ts'

// Each palette has separate ramps for dark and light modules. Even at the
// endpoints of the ramps, a single threshold recovers the encoded matrix.
const tones = {
  ink: { paper: [88, 88, 88], ink: [0, 0, 0], tint: [171, 171, 171] },
  indigo: { paper: [91, 88, 85], ink: [6, 15, 106], tint: [155, 169, 255] },
  rouge: { paper: [68, 92, 98], ink: [99, 0, 13], tint: [251, 146, 135] },
  plain: { paper: [0, 0, 0], ink: [0, 0, 0], tint: [255, 255, 255] },
}

export type Style = keyof typeof tones

const steps = 8
function ramp(from: number[], to: number[]) {
  return Array.from(
    { length: steps + 1 },
    (_, i) =>
      '#' +
      from
        .map((v, j) =>
          Math.round(v + ((to[j] - v) * i) / steps)
            .toString(16)
            .padStart(2, '0')
        )
        .join('')
  )
}

export function renderSvg(
  qr: QrMatrix,
  glyphSvg = '',
  style: Style = glyphSvg ? 'ink' : 'plain'
): string {
  const { size, modules, reserved } = qr
  const side = size + 2 * QUIET_ZONE
  const palette = tones[style]
  const colors = [...ramp([255, 255, 255], palette.tint), ...ramp(palette.paper, palette.ink)]
  const coverage = style === 'plain' ? null : glyphMask(size, glyphSvg)
  const runs = colors.map(() => '')
  // The glyph is only a table of weights. Draw each module exactly once,
  // as a full square. Adjacent squares of the same color share a path.
  for (let y = 0; y < size; y++) {
    let start = 0
    let last = 0
    for (let x = 0; x <= size; x++) {
      const i = y * size + x
      let color = 0
      if (x < size) {
        const dark = modules[i]
        if (!coverage || reserved[i]) {
          color = dark * (colors.length - 1)
        } else {
          const weight = Math.min(1, Math.max(0, (coverage[i] / 255 - 0.15) / 0.65))
          color = dark * (steps + 1) + Math.round(weight * steps)
        }
      }
      if (color !== last) {
        if (last)
          runs[last] +=
            `M${start + QUIET_ZONE} ${y + QUIET_ZONE}h${x - start}v1H${start + QUIET_ZONE}Z`
        start = x
        last = color
      }
    }
  }
  const paths = runs.map((d, i) => d && `<path fill="${colors[i]}" d="${d}"/>`).join('')
  const pixels = side * 8
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${pixels}" height="${pixels}" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges"><rect width="${side}" height="${side}" fill="#fff"/>${paths}</svg>`
}
