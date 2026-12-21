import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { applyDivideByZeroFix } from './agents.js'

describe('applyDivideByZeroFix', () => {
  it('guards the second parameter when it is the divisor', () => {
    const input = 'export function divide(a, b) {\n  return a / b\n}\n'
    const output = applyDivideByZeroFix(input)
    assert.match(output, /if \(Number\(b\) === 0\)/)
    assert.match(output, /Cannot divide by zero/)
  })

  it('guards a single-parameter function using the actual divisor', () => {
    const input = 'export function divide(x) {\n  return total / x\n}\n'
    const output = applyDivideByZeroFix(input)
    assert.match(output, /if \(Number\(x\) === 0\)/)
    assert.equal(output.includes('Number(undefined)'), false)
  })

  it('guards division by a single parameter even when the dividend is numeric', () => {
    const input = 'export function divide(x) {\n  return 10 / x\n}\n'
    const output = applyDivideByZeroFix(input)
    assert.match(output, /if \(Number\(x\) === 0\)/)
  })

  it('reads the full body when nested braces appear before the return', () => {
    const input = `export function divide(a, b) {
  const meta = { op: 'div' }
  return a / b
}
`
    const output = applyDivideByZeroFix(input)
    assert.match(output, /if \(Number\(b\) === 0\)/)
    assert.match(output, /const meta = \{ op: 'div' \}/)
    assert.match(output, /return a \/ b/)
    assert.doesNotThrow(() => new Function(output.replace(/export /g, '')))
  })

  it('keeps nested if/else blocks intact after inserting the guard', () => {
    const input = `export function divide(a, b) {
  if (a > 0) {
    return a / b
  } else {
    return 0
  }
}
`
    const output = applyDivideByZeroFix(input)
    assert.match(output, /if \(Number\(b\) === 0\)/)
    assert.match(output, /\} else \{/)
    assert.match(output, /return 0/)
    assert.doesNotThrow(() => new Function(output.replace(/export /g, '')))
  })

  it('detects an existing guard when the divisor contains $', () => {
    const input = `export function divide(a, b$) {
  if (b$ === 0) {
    throw new RangeError('zero divisor')
  }
  return a / b$
}
`
    const output = applyDivideByZeroFix(input)
    assert.equal(output, input)
  })
})
