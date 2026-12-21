import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parsePrUrl } from './prFetch.js'

describe('parsePrUrl', () => {
  it('parses GitHub pull request URLs', () => {
    const parsed = parsePrUrl('https://github.com/org/repo/pull/42')
    assert.equal(parsed.provider, 'github')
    assert.equal(parsed.owner, 'org')
    assert.equal(parsed.repo, 'repo')
    assert.equal(parsed.number, '42')
  })

  it('parses GitLab merge request URLs', () => {
    const parsed = parsePrUrl('https://gitlab.com/group/project/-/merge_requests/9')
    assert.equal(parsed.provider, 'gitlab')
    assert.equal(parsed.project, 'group/project')
    assert.equal(parsed.number, '9')
  })

  it('returns null for unrelated URLs', () => {
    assert.equal(parsePrUrl('https://example.com/not-a-pr'), null)
  })
})
