import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.join(__dirname, 'data')
const USERS_FILE = path.join(DATA_DIR, 'users.json')

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000
const sessions = new Map()

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })
}

function readUsers() {
  ensureDataDir()
  if (!fs.existsSync(USERS_FILE)) return []
  try {
    return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'))
  } catch {
    return []
  }
}

function writeUsers(users) {
  ensureDataDir()
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8')
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase()
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex')
}

function createToken() {
  return crypto.randomBytes(32).toString('hex')
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  }
}

function createSession(userId) {
  const token = createToken()
  sessions.set(token, { userId, expiresAt: Date.now() + SESSION_TTL_MS })
  return token
}

function getSession(token) {
  if (!token) return null
  const session = sessions.get(token)
  if (!session) return null
  if (session.expiresAt < Date.now()) {
    sessions.delete(token)
    return null
  }
  return session
}

export function getUserFromRequest(req) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  const session = getSession(token)
  if (!session) return null
  const users = readUsers()
  const user = users.find((u) => u.id === session.userId)
  return user ? publicUser(user) : null
}

export function signup({ name, email, password }) {
  const trimmedName = String(name || '').trim()
  const normalizedEmail = normalizeEmail(email)
  const pwd = String(password || '')

  if (!trimmedName || trimmedName.length < 2) {
    const error = new Error('Name must be at least 2 characters.')
    error.status = 400
    throw error
  }
  if (!isValidEmail(normalizedEmail)) {
    const error = new Error('Enter a valid email address.')
    error.status = 400
    throw error
  }
  if (pwd.length < 6) {
    const error = new Error('Password must be at least 6 characters.')
    error.status = 400
    throw error
  }

  const users = readUsers()
  if (users.some((u) => u.email === normalizedEmail)) {
    const error = new Error('An account with this email already exists.')
    error.status = 409
    throw error
  }

  const salt = crypto.randomBytes(16).toString('hex')
  const user = {
    id: crypto.randomUUID(),
    name: trimmedName,
    email: normalizedEmail,
    salt,
    passwordHash: hashPassword(pwd, salt),
    createdAt: new Date().toISOString(),
  }

  users.push(user)
  writeUsers(users)

  const token = createSession(user.id)
  return { user: publicUser(user), token }
}

export function login({ email, password }) {
  const normalizedEmail = normalizeEmail(email)
  const pwd = String(password || '')

  if (!isValidEmail(normalizedEmail) || !pwd) {
    const error = new Error('Invalid email or password.')
    error.status = 401
    throw error
  }

  const users = readUsers()
  const user = users.find((u) => u.email === normalizedEmail)
  if (!user || user.passwordHash !== hashPassword(pwd, user.salt)) {
    const error = new Error('Invalid email or password.')
    error.status = 401
    throw error
  }

  const token = createSession(user.id)
  return { user: publicUser(user), token }
}

export function logout(token) {
  if (token) sessions.delete(token)
  return { ok: true }
}

export function requireAuth(req) {
  const user = getUserFromRequest(req)
  if (!user) {
    const error = new Error('Please log in to start a review.')
    error.status = 401
    throw error
  }
  return user
}
