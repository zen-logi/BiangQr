import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createCanvas, Path2D } from '@napi-rs/canvas'

// The glyph sampler uses the same path and Canvas API as the browser.
Object.assign(globalThis, {
  Path2D,
  document: {
    createElement(tag: string) {
      assert.equal(tag, 'canvas')
      return createCanvas(1, 1)
    },
  },
})

export const glyph = readFileSync(new URL('../public/glyph/biang.svg', import.meta.url), 'utf8')
