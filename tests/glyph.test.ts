import assert from 'node:assert/strict'
import test from 'node:test'
import { Resvg } from '@resvg/resvg-js'
import { glyphMask } from '../src/glyph.ts'
import { encodeQr, QUIET_ZONE } from '../src/qr/index.ts'
import { renderSvg } from '../src/render.ts'
import { glyph } from './glyph-fixture.ts'

const qr = encodeQr('https://example.com/', 22)
const mask = glyphMask(qr.size, glyph)

test('v22 preserves the traditional 𰻞 (U+30EDE) outline', () => {
  assert.equal(qr.size, 105)
  assert.equal(mask.length, qr.size ** 2)
  assert.equal(glyphMask(qr.size, glyph), mask)
  assert.ok(
    mask.some(alpha => alpha > 0 && alpha < 255),
    'Missing partial stroke coverage'
  )
  const area = mask.reduce((sum, alpha) => sum + alpha, 0) / (mask.length * 255)
  assert.ok(area > 0.44 && area < 0.445)

  // The paired 長 strokes and the feet of 馬 distinguish 𰻞 from 𰻝.
  const sample = (x: number, y: number) => mask[y * qr.size + x]
  for (const [x, y] of [
    [8, 17],
    [59, 9],
    [42, 47],
    [76, 47],
    [56, 71],
    [91, 97],
  ]) {
    assert.ok(sample(x, y) > 240, `Missing stroke at ${x},${y}`)
  }
  for (const [x, y] of [
    [10, 34],
    [42, 59],
    [76, 59],
    [84, 93],
  ]) {
    assert.ok(sample(x, y) < 15, `Filled gap at ${x},${y}`)
  }
})

for (const style of ['ink', 'indigo', 'rouge'] as const) {
  test(`${style} / every data module follows the 𰻞 stroke coverage`, () => {
    const width = qr.size + 2 * QUIET_ZONE
    const { pixels } = new Resvg(renderSvg(qr, glyph, style), {
      fitTo: { mode: 'width', value: width },
      font: { loadSystemFonts: false },
    }).render()

    // Infer both tone ramps from the output, independently of the palette.
    const ramps = [new Map<number, number>(), new Map<number, number>()]
    for (let i = 0; i < mask.length; i++) {
      if (qr.reserved[i]) continue
      const x = (i % qr.size) + QUIET_ZONE
      const y = Math.floor(i / qr.size) + QUIET_ZONE
      const p = 4 * (y * width + x)
      const luma = 0.2126 * pixels[p] + 0.7152 * pixels[p + 1] + 0.0722 * pixels[p + 2]
      const ramp = ramps[qr.modules[i]]
      if (ramp.has(mask[i])) assert.equal(luma, ramp.get(mask[i]), `Wrong tone at ${x},${y}`)
      ramp.set(mask[i], luma)
    }
    for (const ramp of ramps) {
      const shades = [...ramp].sort(([a], [b]) => a - b).map(([, luma]) => luma)
      assert.ok(shades[0] - shades.at(-1)! > 40, 'Missing glyph contrast')
      assert.ok(
        shades.every((v, i) => !i || v <= shades[i - 1]),
        'Darker strokes reversed'
      )
      const midpoint = (shades[0] + shades.at(-1)!) / 2
      for (const [alpha, luma] of ramp) {
        if (alpha < 64 || alpha > 191) assert.equal(luma < midpoint, alpha > 191)
      }
    }
  })
}
