import { parseUnifiedDiff, normalizeRelPath } from './parseDiff.js'

export function parsePrUrl(raw) {
  const text = String(raw || '').trim()
  if (!text) return null

  let url
  try {
    url = new URL(text)
  } catch {
    return null
  }

  const parts = url.pathname.split('/').filter(Boolean)

  const pullIndex = parts.indexOf('pull')
  if (pullIndex >= 2 && parts[pullIndex + 1]) {
    return {
      provider: 'github',
      host: url.host,
      apiBase: url.host === 'github.com' ? 'https://api.github.com' : `${url.origin}/api/v3`,
      owner: parts[pullIndex - 2],
      repo: parts[pullIndex - 1].replace(/\.git$/, ''),
      number: parts[pullIndex + 1],
    }
  }

  const mrIndex = parts.indexOf('merge_requests')
  if (parts.includes('-') && mrIndex !== -1 && parts[mrIndex + 1]) {
    const project = parts.slice(0, parts.indexOf('-')).join('/')
    return {
      provider: 'gitlab',
      host: url.host,
      apiBase: `${url.origin}/api/v4`,
      project,
      number: parts[mrIndex + 1],
    }
  }

  return null
}

export function repoAccessMessage(provider, status, token, body = '') {
  const host = provider === 'gitlab' ? 'GitLab' : 'GitHub'
  const detail = String(body || '').slice(0, 180)

  if (!token && (status === 401 || status === 403 || status === 404)) {
    return `This ${host} repository is private or not publicly accessible. Add a git token with repo access and try again.`
  }
  if (token && status === 401) {
    return `The git token was rejected by ${host}. Check the token and try again.`
  }
  if (token && (status === 403 || status === 404)) {
    return `Could not access this ${host} pull request. Check the URL, or use a git token that can read the repository.`
  }
  if (status === 403 && /rate limit/i.test(detail)) {
    return `${host} rate limit reached. Add a git token and try again.`
  }
  return `${host} API ${status}: ${detail || 'request failed'}`
}

async function githubRequest(url, token, accept = 'application/vnd.github+json') {
  const headers = {
    Accept: accept,
    'User-Agent': 'pr-review-tool',
  }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(url, { headers })
  const body = await response.text()
  if (!response.ok) {
    const error = new Error(repoAccessMessage('github', response.status, token, body))
    error.status = response.status === 401 || response.status === 403 || response.status === 404 ? 400 : 502
    throw error
  }
  return { body, response }
}

async function gitlabRequest(url, token) {
  const headers = { 'User-Agent': 'pr-review-tool' }
  if (token) headers['PRIVATE-TOKEN'] = token
  const response = await fetch(url, { headers })
  const body = await response.text()
  if (!response.ok) {
    const error = new Error(repoAccessMessage('gitlab', response.status, token, body))
    error.status = response.status === 401 || response.status === 403 || response.status === 404 ? 400 : 502
    throw error
  }
  return JSON.parse(body)
}

async function fetchGithubPr(parsed, token) {
  const repo = `${parsed.apiBase}/repos/${parsed.owner}/${parsed.repo}`
  const { body: prBody } = await githubRequest(`${repo}/pulls/${parsed.number}`, token)
  const pr = JSON.parse(prBody)

  const files = []
  let page = 1
  while (page <= 10) {
    const { body } = await githubRequest(
      `${repo}/pulls/${parsed.number}/files?per_page=100&page=${page}`,
      token,
    )
    const batch = JSON.parse(body)
    if (!Array.isArray(batch) || batch.length === 0) break
    files.push(...batch)
    if (batch.length < 100) break
    page += 1
  }

  const reconstructed = []
  for (const file of files) {
    if (file.status === 'removed') continue
    const path = normalizeRelPath(file.filename)
    let content = ''
    if (file.raw_url) {
      try {
        const headers = { 'User-Agent': 'pr-review-tool' }
        if (token) headers.Authorization = `Bearer ${token}`
        const raw = await fetch(file.raw_url, { headers })
        if (raw.ok) content = await raw.text()
      } catch {
        content = ''
      }
    }
    if (!content && file.patch) {
      const fakeDiff = `--- a/${path}\n+++ b/${path}\n${file.patch}\n`
      content = parseUnifiedDiff(fakeDiff)[0]?.content || ''
    }
    reconstructed.push({
      path,
      content,
      source: 'pr',
      status: file.status,
      additions: file.additions,
      deletions: file.deletions,
    })
  }

  const diffParts = files
    .filter((file) => file.patch)
    .map((file) => `diff --git a/${file.filename} b/${file.filename}\n--- a/${file.filename}\n+++ b/${file.filename}\n${file.patch}`)

  return {
    details: {
      provider: 'github',
      url: pr.html_url,
      number: pr.number,
      title: pr.title,
      body: pr.body || '',
      state: pr.state,
      draft: Boolean(pr.draft),
      author: pr.user?.login || '',
      base: pr.base?.ref || '',
      head: pr.head?.ref || '',
      createdAt: pr.created_at,
      updatedAt: pr.updated_at,
      changedFiles: pr.changed_files ?? files.length,
      additions: pr.additions ?? 0,
      deletions: pr.deletions ?? 0,
      commits: pr.commits ?? 0,
    },
    files: reconstructed,
    diff: diffParts.join('\n'),
  }
}

async function fetchGitlabMr(parsed, token) {
  const projectId = encodeURIComponent(parsed.project)
  const mr = await gitlabRequest(
    `${parsed.apiBase}/projects/${projectId}/merge_requests/${parsed.number}`,
    token,
  )
  const changes = await gitlabRequest(
    `${parsed.apiBase}/projects/${projectId}/merge_requests/${parsed.number}/changes`,
    token,
  )

  const reconstructed = []
  const diffParts = []
  for (const change of changes.changes || []) {
    if (change.deleted_file) continue
    const path = normalizeRelPath(change.new_path || change.old_path)
    const fakeDiff = `--- a/${change.old_path}\n+++ b/${change.new_path}\n${change.diff || ''}\n`
    const content = parseUnifiedDiff(fakeDiff)[0]?.content || ''
    reconstructed.push({ path, content, source: 'pr', status: change.new_file ? 'added' : 'modified' })
    if (change.diff) {
      diffParts.push(
        `diff --git a/${change.old_path} b/${change.new_path}\n--- a/${change.old_path}\n+++ b/${change.new_path}\n${change.diff}`,
      )
    }
  }

  return {
    details: {
      provider: 'gitlab',
      url: mr.web_url,
      number: mr.iid,
      title: mr.title,
      body: mr.description || '',
      state: mr.state,
      draft: Boolean(mr.draft || mr.work_in_progress),
      author: mr.author?.username || '',
      base: mr.target_branch || '',
      head: mr.source_branch || '',
      createdAt: mr.created_at,
      updatedAt: mr.updated_at,
      changedFiles: reconstructed.length,
      additions: 0,
      deletions: 0,
      commits: null,
    },
    files: reconstructed,
    diff: diffParts.join('\n'),
  }
}

export async function fetchPullRequest(prUrl, token) {
  const parsed = parsePrUrl(prUrl)
  if (!parsed) {
    const error = new Error('Paste a GitHub pull request URL or a GitLab merge request URL.')
    error.status = 400
    throw error
  }

  try {
    if (parsed.provider === 'github') return await fetchGithubPr(parsed, token)
    return await fetchGitlabMr(parsed, token)
  } catch (error) {
    if (error.status) throw error
    const wrapped = new Error(
      `Could not fetch the PR (${error.message}). Check the URL, or import files / paste the diff instead.`,
    )
    wrapped.status = 502
    throw wrapped
  }
}
