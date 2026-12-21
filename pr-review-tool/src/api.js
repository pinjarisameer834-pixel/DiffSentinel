const TOKEN_KEY = 'diffsentinel_token'

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

export function setStoredToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // ignore
  }
}

function authHeaders() {
  const token = getStoredToken()
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

async function parseResponse(response) {
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`)
  }
  return data
}

export async function fetchCurrentUser() {
  const token = getStoredToken()
  if (!token) return null
  const response = await fetch('/api/auth/me', { headers: authHeaders() })
  if (response.status === 401) {
    setStoredToken('')
    return null
  }
  const data = await parseResponse(response)
  return data.user
}

export async function signupUser(payload) {
  const response = await fetch('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await parseResponse(response)
  setStoredToken(data.token)
  return data.user
}

export async function loginUser(payload) {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await parseResponse(response)
  setStoredToken(data.token)
  return data.user
}

export async function logoutUser() {
  const token = getStoredToken()
  if (token) {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: authHeaders(),
    }).catch(() => {})
  }
  setStoredToken('')
}

export async function reviewPullRequest(payload) {
  const response = await fetch('/api/review', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  })
  return parseResponse(response)
}

export function downloadTextFile(filename, content) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export async function copyText(text) {
  await navigator.clipboard.writeText(text)
}
