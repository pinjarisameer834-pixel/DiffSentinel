import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { autoFixedContent, lintFiles } from './lint.js'

describe('autoFixedContent', () => {
  it('rewrites loose equality after spaces, parentheses, and identifiers', () => {
    assert.equal(autoFixedContent('if (total == 10) {'), 'if (total === 10) {')
    assert.equal(autoFixedContent('(a==b)'), '(a===b)')
    assert.equal(autoFixedContent('a==b'), 'a===b')
    assert.equal(autoFixedContent('x != y'), 'x !== y')
    assert.equal(autoFixedContent('foo!=bar'), 'foo!==bar')
  })

  it('leaves strict equality unchanged', () => {
    assert.equal(autoFixedContent('x === y'), 'x === y')
    assert.equal(autoFixedContent('x !== y'), 'x !== y')
  })

  it('leaves comparison operators and invalid =>=/<== sequences unchanged', () => {
    assert.equal(autoFixedContent('a >= b'), 'a >= b')
    assert.equal(autoFixedContent('a <= b'), 'a <= b')
    assert.equal(autoFixedContent('a >== b'), 'a >== b')
    assert.equal(autoFixedContent('a <== b'), 'a <== b')
    assert.equal(autoFixedContent('a >!= b'), 'a >!= b')
    assert.equal(autoFixedContent('a <!= b'), 'a <!= b')
  })
})

describe('cognitive complexity', () => {
  it('counts decision keywords without adding a point for bare else', async () => {
    const sixIfsSixElses = Array.from({ length: 6 }, (_, i) => `if (x${i}) { y++ } else { y-- }`).join('\n')
    const elevenIfs = Array.from({ length: 11 }, (_, i) => `if (x${i}) { y++ }`).join('\n')

    const below = await lintFiles([{ path: 'src/branch.js', content: sixIfsSixElses }])
    const above = await lintFiles([{ path: 'src/branch.js', content: elevenIfs }])

    assert.equal(
      below.sonarIssues.some((item) => item.rule === 'sonarjs/cognitive-complexity'),
      false,
    )
    assert.equal(
      above.sonarIssues.some((item) => item.rule === 'sonarjs/cognitive-complexity'),
      true,
    )
  })
})
