import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getUserFromRequest, login, logout, requireAuth, signup } from './auth.js'
import { runPipeline } from './pipeline.js'
import { enableSystemCertificates } from './systemCa.js'

enableSystemCertificates()

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PROJECT_ROOT = path.resolve(__dirname, '..')
const PORT = Number(process.env.PORT) || 8787
const MAX_BODY = 6 * 1024 * 1024

function loadEnv() {
  const envPath = path.join(PROJECT_ROOT, '.env')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq === -1) continue
    const key = trimmed.slice(0, eq).trim()
    let value = trimmed.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (!process.env[key]) process.env[key] = value
  }
}

loadEnv()

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        const error = new Error('Request body too large')
        error.status = 413
        reject(error)
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function bearerToken(req) {
  const header = req.headers.authorization || ''
  return header.startsWith('Bearer ') ? header.slice(7).trim() : ''
}

const server = http.createServer(async (req, res) => {
  setCors(res)
  const url = new URL(req.url || '/', 'http://127.0.0.1')

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/health') {
    sendJson(res, 200, { ok: true, service: 'diffsentinel' })
    return
  }

  if (req.method === 'GET' && url.pathname === '/api/auth/me') {
    const user = getUserFromRequest(req)
    if (!user) {
      sendJson(res, 401, { error: 'Not authenticated' })
      return
    }
    sendJson(res, 200, { user })
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/signup') {
    try {
      const raw = await readBody(req)
      const payload = raw ? JSON.parse(raw) : {}
      const result = signup(payload)
      sendJson(res, 201, result)
    } catch (error) {
      if (error instanceof SyntaxError) {
        sendJson(res, 400, { error: 'Invalid JSON body' })
        return
      }
      sendJson(res, error.status || 500, { error: error.message || 'Signup failed' })
    }
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/login') {
    try {
      const raw = await readBody(req)
      const payload = raw ? JSON.parse(raw) : {}
      const result = login(payload)
      sendJson(res, 200, result)
    } catch (error) {
      if (error instanceof SyntaxError) {
        sendJson(res, 400, { error: 'Invalid JSON body' })
        return
      }
      sendJson(res, error.status || 500, { error: error.message || 'Login failed' })
    }
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
    logout(bearerToken(req))
    sendJson(res, 200, { ok: true })
    return
  }

  if (req.method === 'POST' && url.pathname === '/api/review') {
    try {
      requireAuth(req)
      const raw = await readBody(req)
      const payload = raw ? JSON.parse(raw) : {}
      const report = await runPipeline({
        diff: payload.diff || '',
        files: payload.files || [],
        prUrl: String(payload.prUrl || ''),
        gitToken: String(payload.gitToken || ''),
        apiKey: String(payload.apiKey || ''),
        apiBaseUrl: String(payload.apiBaseUrl || ''),
        model: String(payload.model || ''),
      })
      sendJson(res, 200, report)
    } catch (error) {
      if (error instanceof SyntaxError) {
        sendJson(res, 400, { error: 'Invalid JSON body' })
        return
      }
      sendJson(res, error.status || 500, { error: error.message || 'Review failed' })
    }
    return
  }

  sendJson(res, 404, { error: 'Not found' })
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`DiffSentinel API listening on http://127.0.0.1:${PORT}`)
})
