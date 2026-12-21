import path from 'node:path'

const JS_TS_EXT = /\.(js|jsx|mjs|cjs|ts|tsx)$/i
const TEST_FILE = /\.(test|spec)\.(js|jsx|mjs|cjs|ts|tsx)$/i
const TEST_DIR = /(^|\/)(__tests__|tests|test)(\/|$)/i

export function isJsTsFile(filePath) {
  return JS_TS_EXT.test(filePath)
}

export function isTestFile(filePath) {
  const normalized = normalizeRelPath(filePath)
  return TEST_FILE.test(normalized) || TEST_DIR.test(normalized)
}

export function normalizeRelPath(filePath) {
  const raw = String(filePath || '')
    .replace(/\\/g, '/')
    .replace(/^file:\/\//, '')
    .split('\t')[0]
    .trim()
  let cleaned = raw.replace(/^[ab]\//, '')
  if (cleaned.startsWith('/')) cleaned = cleaned.slice(1)
  cleaned = path.posix.normalize(cleaned).replace(/^(\.\.(\/|$))+/, '')
  if (!cleaned || cleaned === '.' || cleaned === '/dev/null') return ''
  return cleaned.replace(/^\/+/, '')
}

export function parseUnifiedDiff(diffText) {
  if (!diffText || !String(diffText).trim()) return []

  const text = String(diffText).replace(/\r\n/g, '\n')
  const chunks = splitDiffChunks(text)
  const files = []

  for (const chunk of chunks) {
    const parsed = parseFileChunk(chunk)
    if (parsed) files.push(parsed)
  }

  return files
}

export function mergeInputFiles(diffText, uploadedFiles = []) {
  const byPath = new Map()

  for (const file of parseUnifiedDiff(diffText)) {
    byPath.set(file.path, file)
  }

  for (const file of uploadedFiles) {
    const rel = normalizeRelPath(file.path || file.name || '')
    if (!rel) continue
    byPath.set(rel, {
      path: rel,
      content: String(file.content ?? ''),
      deleted: false,
      source: 'upload',
    })
  }

  return [...byPath.values()].filter((file) => !file.deleted)
}

function splitDiffChunks(text) {
  if (/^diff --git /m.test(text)) {
    return text.split(/(?=^diff --git )/m).filter((chunk) => chunk.trim())
  }
  if (/^--- /m.test(text)) {
    return text.split(/(?=^--- )/m).filter((chunk) => chunk.trim())
  }
  return []
}

function parseFileChunk(chunk) {
  const plusMatch = chunk.match(/^\+\+\+ (.+)$/m)
  const gitMatch = chunk.match(/^diff --git a\/(.+) b\/(.+)$/m)
  const isDeleted =
    /^\+\+\+ \/dev\/null$/m.test(chunk) || /^deleted file mode /m.test(chunk)

  let filePath = ''
  if (plusMatch) filePath = normalizeRelPath(plusMatch[1])
  if (!filePath && gitMatch) filePath = normalizeRelPath(gitMatch[2])
  if (!filePath) return null

  if (isDeleted) {
    return { path: filePath, content: '', deleted: true, source: 'diff' }
  }

  const hunks = parseHunks(chunk)
  if (hunks.length === 0 && /^new file mode /m.test(chunk)) {
    return { path: filePath, content: '', deleted: false, source: 'diff' }
  }
  if (hunks.length === 0) return null

  return {
    path: filePath,
    content: reconstructNewFile(hunks),
    deleted: false,
    source: 'diff',
  }
}

function parseHunks(chunk) {
  const hunks = []
  const lines = chunk.split('\n')
  let current = null

  for (const line of lines) {
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line)
    if (header) {
      if (current) hunks.push(current)
      current = {
        newStart: Number(header[3]),
        newCount: header[4] == null ? 1 : Number(header[4]),
        bodyLines: [],
      }
      continue
    }
    if (current) current.bodyLines.push(line)
  }
  if (current) hunks.push(current)
  return hunks
}

function reconstructNewFile(hunks) {
  const last = hunks[hunks.length - 1]
  const maxLine = Math.max(
    0,
    ...hunks.map((hunk) => {
      let count = 0
      for (const line of hunk.bodyLines) {
        if (line.startsWith('\\') || line.startsWith('-')) continue
        if (line.startsWith('+') || line.startsWith(' ') || line === '') count += 1
      }
      return Math.max(hunk.newStart + hunk.newCount - 1, hunk.newStart + count - 1)
    }),
  )

  if (last.newCount === 0 && maxLine === 0) return ''

  const lines = Array.from({ length: maxLine }, () => '')

  for (const hunk of hunks) {
    let index = hunk.newStart - 1
    for (const raw of hunk.bodyLines) {
      if (raw.startsWith('\\ No newline')) continue
      if (raw.startsWith('-')) continue
      if (raw.startsWith('+') || raw.startsWith(' ')) {
        if (index >= 0) {
          while (lines.length <= index) lines.push('')
          lines[index] = raw.slice(1)
        }
        index += 1
      }
    }
  }

  while (lines.length > 0 && lines[lines.length - 1] === '' && last.newCount > 0) {
    const expected = last.newStart + last.newCount - 1
    if (lines.length > expected) lines.pop()
    else break
  }

  return lines.join('\n')
}
