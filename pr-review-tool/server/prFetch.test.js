import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parsePrUrl, repoAccessMessage } from './prFetch.js'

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

describe('repoAccessMessage', () => {
  it('asks for a token when a private repo is requested without one', () => {
    assert.match(
      repoAccessMessage('github', 404, ''),
      /private or not publicly accessible. Add a git token/,
    )
  })

  it('does not ask for a token when a public request fails for another reason', () => {
    assert.equal(
      repoAccessMessage('github', 500, '', 'boom'),
      'GitHub API 500: boom',
    )
  })
})
