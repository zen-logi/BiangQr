import assert from 'node:assert/strict'
import test from 'node:test'
import { encodeQr, MAX_BYTES } from './index.ts'

test('chooses a larger symbol only when UTF-8 and the segment headers need it', () => {
  // Version 16-H fits 250 ASCII bytes, or 249 bytes with a UTF-8 ECI.
  assert.equal(encodeQr('a'.repeat(250), 16).version, 16)
  assert.equal(encodeQr('a'.repeat(251), 16).version, 17)
  assert.equal(encodeQr('麺'.repeat(83), 16).version, 16)
  assert.equal(encodeQr('麺'.repeat(83) + 'a', 16).version, 17)
  assert.equal(encodeQr('𰻞'.repeat(MAX_BYTES / 4)).version, 40)
})

test('rejects invalid and oversized input without truncation or Unicode substitution', () => {
  for (const text of ['', '\uD800', '𰻞'.repeat(MAX_BYTES / 4) + 'a', 'a'.repeat(MAX_BYTES + 1)]) {
    assert.throws(() => encodeQr(text), RangeError)
  }
  for (const version of [0, 1.5, 41, NaN]) {
    assert.throws(() => encodeQr('x', version), RangeError)
  }
})

test('protects function patterns without reserving data or parity modules', () => {
  // Expected bit counts include remainder bits. The samples cover version
  // information at v7 and the exceptional alignment pitch at v32.
  const samples = [
    [1, 208, []],
    [2, 359, [18]],
    [7, 1568, [22, 38]],
    [16, 5867, [26, 50, 74]],
    [32, 19723, [34, 60, 86, 112, 138]],
    [40, 29648, [30, 58, 86, 114, 142, 170]],
  ] as const
  for (const [version, bits, centers] of samples) {
    const { size, modules, reserved } = encodeQr('x', version)
    assert.equal(size, 17 + 4 * version)
    assert.equal(modules.length, size * size)
    assert.equal(reserved.length, size * size)
    assert.equal(reserved.filter(bit => bit === 0).length, bits)
    for (const center of centers) {
      for (let y = -2; y <= 2; y++) {
        for (let x = -2; x <= 2; x++) {
          const i = (center + y) * size + center + x
          assert.equal(reserved[i], 1)
          assert.equal(modules[i], Number(Math.max(Math.abs(x), Math.abs(y)) !== 1))
        }
      }
    }
  }
})
