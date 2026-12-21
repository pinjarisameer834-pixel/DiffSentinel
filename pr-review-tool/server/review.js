import { isJsTsFile, isTestFile } from './parseDiff.js'

const RULES = [
  {
    id: 'eval',
    severity: 'error',
    title: 'Dangerous eval() usage',
    why: 'eval executes arbitrary strings as code and is a common injection vector.',
    pattern: /\beval\s*\(/,
    suggestion: 'Remove eval(). Parse data with JSON.parse or call a named function instead.',
  },
  {
    id: 'new-func',
    severity: 'error',
    title: 'Function constructor used as eval',
    why: 'new Function() is equivalent to eval and can run untrusted code.',
    pattern: /new\s+Function\s*\(/,
    suggestion: 'Replace the Function constructor with a regular function or a map of handlers.',
  },
  {
    id: 'inner-html',
    severity: 'error',
    title: 'Unsanitized innerHTML assignment',
    why: 'Assigning untrusted strings to innerHTML can introduce XSS.',
    pattern: /\.innerHTML\s*=/,
    suggestion: 'Use textContent for plain text, or a sanitizer if HTML is required.',
  },
  {
    id: 'document-write',
    severity: 'error',
    title: 'document.write() call',
    why: 'document.write overwrites the document and is unsafe with untrusted input.',
    pattern: /document\.write\s*\(/,
    suggestion: 'Update the DOM with createElement / textContent instead of document.write.',
  },
  {
    id: 'hardcoded-secret',
    severity: 'error',
    title: 'Possible hardcoded secret',
    why: 'Credentials committed in source leak as soon as the diff is shared.',
    pattern:
      /\b(password|passwd|secret|api[_-]?key|token|access[_-]?key)\b\s*[:=]\s*['"][^'"]+['"]/i,
    suggestion: 'Move the value to an environment variable or secret manager and load it at runtime.',
  },
  {
    id: 'empty-catch',
    severity: 'warning',
    title: 'Empty catch block',
    why: 'Swallowed errors hide failures and make production bugs hard to diagnose.',
    pattern: /catch\s*\([^)]*\)\s*\{\s*\}/,
    suggestion: 'Log the error, rethrow it, or handle the failure path explicitly.',
  },
  {
    id: 'eqeq',
    severity: 'warning',
    title: 'Loose equality (== / !=)',
    why: 'Loose equality coerces types and can produce surprising branch results.',
    pattern: /(?<![!<>=])[!=]=(?!=)/,
    suggestion: 'Use === and !== so comparisons are type-safe.',
  },
  {
    id: 'var',
    severity: 'warning',
    title: 'var declaration',
    why: 'var is function-scoped and can leak or overwrite bindings unexpectedly.',
    pattern: /\bvar\s+\w+/,
    suggestion: 'Replace var with const, or let if the binding is reassigned.',
  },
  {
    id: 'todo',
    severity: 'info',
    title: 'Leftover TODO / FIXME',
    why: 'These markers usually mean unfinished work is about to ship.',
    pattern: /\b(TODO|FIXME|HACK|XXX)\b/,
    suggestion: 'Resolve the leftover work or track it in an issue and remove the comment.',
  },
  {
    id: 'console',
    severity: 'info',
    title: 'console logging in production path',
    why: 'Stray logs add noise and can leak data in the browser console.',
    pattern: /console\.(log|debug|info|warn|error)\s*\(/,
    suggestion: 'Remove the log or gate it behind a debug flag.',
  },
]

function lineNumberAt(source, index) {
  return source.slice(0, index).split('\n').length
}

function snippetAround(source, index) {
  const lines = source.split('\n')
  const line = lineNumberAt(source, index)
  return lines[line - 1]?.trim() || ''
}

export function heuristicReview(files) {
  const requiredChanges = []
  const suggestions = []
  const jsFiles = files.filter((file) => isJsTsFile(file.path) && !isTestFile(file.path))
  const testFiles = files.filter((file) => isTestFile(file.path))

  for (const file of files) {
    const source = file.content || ''
    for (const rule of RULES) {
      rule.pattern.lastIndex = 0
      let match
      const regex = new RegExp(rule.pattern.source, rule.pattern.flags.includes('g') ? rule.pattern.flags : `${rule.pattern.flags}g`)
      while ((match = regex.exec(source))) {
        const line = lineNumberAt(source, match.index)
        const item = {
          id: `${rule.id}:${file.path}:${line}`,
          file: file.path,
          line,
          severity: rule.severity,
          title: rule.title,
          why: rule.why,
          suggestion: rule.suggestion,
          snippet: snippetAround(source, match.index),
          source: 'rules',
        }
        if (rule.severity === 'error' || rule.severity === 'warning') {
          requiredChanges.push(item)
        }
        suggestions.push({
          file: file.path,
          line,
          title: rule.title,
          before: item.snippet,
          after: rule.suggestion,
          source: 'rules',
        })
      }
    }

    if (/fetch\s*\(/.test(source) && !/catch\s*\(/.test(source) && !/\.catch\s*\(/.test(source)) {
      requiredChanges.push({
        id: `fetch-errors:${file.path}`,
        file: file.path,
        line: lineNumberAt(source, source.search(/fetch\s*\(/)),
        severity: 'warning',
        title: 'fetch() without error handling',
        why: 'Network failures and non-OK responses will go unhandled.',
        suggestion: 'Wrap fetch in try/catch and check response.ok before parsing the body.',
        snippet: 'fetch(...)',
        source: 'rules',
      })
    }
  }

  if (jsFiles.length > 0 && testFiles.length === 0) {
    requiredChanges.push({
      id: 'missing-tests',
      file: jsFiles[0].path,
      line: 1,
      severity: 'error',
      title: 'No test files in this change',
      why: 'Without tests, regressions in the new code will not be caught.',
      suggestion: 'Add unit tests for each exported function and component. Generated tests are included in this report.',
      snippet: '',
      source: 'rules',
    })
  }

  return { requiredChanges, suggestions }
}

function extractJsonObject(text) {
  if (!text) return null
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end === -1) return null
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
}

export async function llmReview(files, extraContext, apiKey, baseUrl, model) {
  if (!apiKey) return { requiredChanges: [], suggestions: [], error: null }

  const endpoint = `${(baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`
  const payload = {
    files: files.map((file) => ({
      path: file.path,
      content: file.content.slice(0, 12_000),
    })),
    lintAndSonar: extraContext,
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 35_000)

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: model || 'gpt-4o-mini',
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'You are a senior PR reviewer. Return JSON with keys requiredChanges and suggestions. ' +
              'requiredChanges: [{file,line,severity,title,why,suggestion,snippet}]. ' +
              'suggestions: [{file,line,title,before,after}]. ' +
              'severity must be error, warning, or info. Focus on bugs, security, missing tests, and concrete fixes.',
          },
          { role: 'user', content: JSON.stringify(payload) },
        ],
      }),
    })

    if (!response.ok) {
      const body = await response.text()
      return {
        requiredChanges: [],
        suggestions: [],
        error: `LLM request failed (${response.status}): ${body.slice(0, 240)}`,
      }
    }

    const data = await response.json()
    const parsed = extractJsonObject(data.choices?.[0]?.message?.content || '')
    if (!parsed) {
      return { requiredChanges: [], suggestions: [], error: 'LLM returned non-JSON content' }
    }

    const requiredChanges = Array.isArray(parsed.requiredChanges)
      ? parsed.requiredChanges.map((item, index) => ({
          id: `llm:${item.file || 'file'}:${item.line || index}`,
          file: item.file || files[0]?.path || 'unknown',
          line: Number(item.line) || 1,
          severity: item.severity || 'warning',
          title: item.title || 'Review finding',
          why: item.why || '',
          suggestion: item.suggestion || item.after || '',
          snippet: item.snippet || item.before || '',
          source: 'llm',
        }))
      : []

    const suggestions = Array.isArray(parsed.suggestions)
      ? parsed.suggestions.map((item) => ({
          file: item.file || files[0]?.path || 'unknown',
          line: Number(item.line) || 1,
          title: item.title || 'Suggested fix',
          before: item.before || '',
          after: item.after || item.suggestion || '',
          source: 'llm',
        }))
      : []

    return { requiredChanges, suggestions, error: null }
  } catch (error) {
    return {
      requiredChanges: [],
      suggestions: [],
      error: error.name === 'AbortError' ? 'LLM request timed out' : error.message,
    }
  } finally {
    clearTimeout(timer)
  }
}

export function applySimpleFixes(content) {
  let next = content
  next = next.replace(/\bvar\s+/g, 'let ')
  next = next.replace(/(?<![!<>=])==(?!=)/g, '===')
  next = next.replace(/(?<![!<>=])!=(?!=)/g, '!==')
  next = next.replace(/\.innerHTML\s*=/g, '.textContent =')
  return next
}

export function buildFixedFiles(files, eslintFixed) {
  const byPath = new Map(eslintFixed.map((file) => [file.path, file]))

  for (const file of files) {
    if (!isJsTsFile(file.path) || isTestFile(file.path)) continue
    const base = byPath.get(file.path)?.content ?? file.content
    const patched = applySimpleFixes(base)
    if (patched !== file.content) {
      byPath.set(file.path, {
        path: file.path,
        content: patched,
        reason: 'Lint auto-fix plus rule-based patches (var/==/innerHTML)',
      })
    }
  }

  return [...byPath.values()]
}

export async function runReview(files, lintContext, options) {
  const heuristic = heuristicReview(files)
  const llm = await llmReview(
    files,
    lintContext,
    options.apiKey,
    options.baseUrl,
    options.model,
  )

  const requiredChanges = [...heuristic.requiredChanges, ...llm.requiredChanges]
  const suggestions = [...heuristic.suggestions, ...llm.suggestions]
  const seen = new Set()
  const dedupedRequired = []
  for (const item of requiredChanges) {
    const key = `${item.title}|${item.file}|${item.line}`
    if (seen.has(key)) continue
    seen.add(key)
    dedupedRequired.push(item)
  }

  const rank = { error: 0, warning: 1, info: 2 }
  dedupedRequired.sort((a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9))

  return {
    requiredChanges: dedupedRequired,
    suggestions,
    llmError: llm.error,
  }
}
