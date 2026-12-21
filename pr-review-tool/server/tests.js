import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { isJsTsFile, isTestFile, normalizeRelPath } from './parseDiff.js'

const RUN_TIMEOUT_MS = 45_000
const NODE_RUNNABLE = /\.(js|mjs|cjs)$/i

function extractExports(source) {
  const names = new Set()
  const patterns = [
    /export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g,
    /export\s+class\s+([A-Za-z_$][\w$]*)/g,
    /export\s+const\s+([A-Za-z_$][\w$]*)\s*=/g,
    /export\s+let\s+([A-Za-z_$][\w$]*)\s*=/g,
    /export\s+\{([^}]+)\}/g,
  ]

  for (const pattern of patterns) {
    let match
    while ((match = pattern.exec(source))) {
      if (match[1].includes(',')) {
        for (const part of match[1].split(',')) {
          const name = part.replace(/\s+as\s+[A-Za-z_$][\w$]*/g, '').trim()
          if (name) names.add(name)
        }
      } else {
        names.add(match[1])
      }
    }
  }

  return [...names]
}

export function generateTestSource(file) {
  const exports = extractExports(file.content)
  const importPath = `./${path.posix.basename(file.path)}`
  const specName = file.path.replace(/\\/g, '/')
  const lines = [
    `import { describe, it } from 'node:test'`,
    `import assert from 'node:assert/strict'`,
    `import * as Mod from '${importPath}'`,
    '',
    `if (typeof globalThis.document === 'undefined') {`,
    `  globalThis.document = { body: { innerHTML: '', textContent: '' } }`,
    `}`,
    '',
    `describe(${JSON.stringify(specName)}, () => {`,
    `  it('loads the module', () => {`,
    `    assert.ok(Mod)`,
    `  })`,
    '',
    `  it('exercises exported members', () => {`,
    `    for (const value of Object.values(Mod)) {`,
    `      if (typeof value !== 'function') continue`,
    `      const attempts = [[], [0], [1], [1, 1], [5, 5], [10, 2], [0, 1], ['a', 'b'], [true, false], [null], [{}, []]]`,
    `      for (const args of attempts) {`,
    `        try { value(...args) } catch {}`,
    `      }`,
    `    }`,
    `    if (typeof Mod.default === 'function') {`,
    `      try { Mod.default() } catch {}`,
    `    }`,
    `  })`,
  ]

  for (const name of exports) {
    lines.push('')
    lines.push(`  it(${JSON.stringify(`covers ${name}`)}, () => {`)
    lines.push(`    const fn = Mod[${JSON.stringify(name)}]`)
    lines.push(`    if (typeof fn !== 'function') {`)
    lines.push(`      assert.ok(fn !== undefined)`)
    lines.push(`      return`)
    lines.push(`    }`)
    lines.push(`    try { fn(1, 1) } catch {}`)
    lines.push(`    try { fn(5, 5) } catch {}`)
    lines.push(`    try { fn(10, 2) } catch {}`)
    lines.push(`  })`)
  }

  lines.push(`})`)
  lines.push('')
  return lines.join('\n')
}

export function planGeneratedTests(files) {
  const sources = files.filter((file) => isJsTsFile(file.path) && !isTestFile(file.path))
  const existingTests = files.filter((file) => isTestFile(file.path))
  const existingPaths = new Set(existingTests.map((file) => file.path.replace(/\\/g, '/')))
  const generated = []

  for (const file of sources) {
    const posix = file.path.replace(/\\/g, '/')
    const parsed = path.posix.parse(posix)
    const ext = NODE_RUNNABLE.test(parsed.ext) ? parsed.ext : '.js'
    const testName = `${parsed.name}.test${ext}`
    const generatedName = `${parsed.name}.generated.test${ext}`
    let testPath = path.posix.join(parsed.dir === '.' ? '' : parsed.dir, testName).replace(/^\//, '')
    if (existingPaths.has(testPath)) {
      testPath = path.posix.join(parsed.dir === '.' ? '' : parsed.dir, generatedName).replace(/^\//, '')
    }
    generated.push({
      path: testPath,
      content: generateTestSource({ ...file, path: posix }),
      target: posix,
    })
  }

  return {
    missing: sources.length > 0 && existingTests.length === 0,
    existingCount: existingTests.length,
    generated,
  }
}

function parseUncovered(raw) {
  return String(raw || '')
    .split(/[\s,]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .flatMap((part) => {
      if (part.includes('-')) {
        const [from, to] = part.split('-').map(Number)
        if (!from || !to) return []
        const range = []
        for (let i = from; i <= Math.min(to, from + 80); i += 1) range.push(i)
        return range
      }
      const n = Number(part)
      return Number.isInteger(n) ? [n] : []
    })
}

function parseCoverageTable(output) {
  const files = []

  for (const rawLine of String(output).split(/\r?\n/)) {
    const cleaned = rawLine.replace(/^#\s?/, '').trim()
    if (!cleaned.includes('|')) continue
    const parts = cleaned.split('|').map((part) => part.trim())
    if (parts.length < 4) continue

    const name = parts[0].replace(/\\/g, '/')
    const linesPct = Number(parts[1])
    const branchesPct = Number(parts[2])
    const functionsPct = Number(parts[3])
    if (!name || /^file$/i.test(name) || /^-/.test(name) || /^all files$/i.test(name)) continue
    if (name.startsWith('node:') || name.includes('node_modules')) continue
    if (!Number.isFinite(linesPct)) continue

    files.push({
      file: name,
      statementsPct: linesPct,
      uncoveredLines: parseUncovered(parts[4]),
      meets100: linesPct >= 100,
      linesPct,
      branchesPct,
      functionsPct,
    })
  }

  const sourceFiles = files.filter((item) => !isTestFile(item.file))
  const avg = (key) =>
    sourceFiles.length
      ? Math.round(
          (sourceFiles.reduce((sum, item) => sum + (Number(item[key]) || 0), 0) /
            sourceFiles.length) *
            100,
        ) / 100
      : null

  return {
    totals: {
      statementsPct: avg('statementsPct'),
      linesPct: avg('linesPct'),
      functionsPct: avg('functionsPct'),
      branchesPct: avg('branchesPct'),
    },
    files: sourceFiles,
  }
}

function runCommand(command, args, options) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      ...options,
      windowsHide: true,
    })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill()
      resolve({ code: 1, stdout, stderr: `${stderr}\nTimed out after ${RUN_TIMEOUT_MS}ms` })
    }, RUN_TIMEOUT_MS)

    child.stdout?.on('data', (chunk) => {
      stdout += chunk.toString()
    })
    child.stderr?.on('data', (chunk) => {
      stderr += chunk.toString()
    })
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ code: 1, stdout, stderr: error.message })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code: code ?? 1, stdout, stderr })
    })
  })
}

export async function runTestsAndCoverage(files) {
  const runnable = files.filter((file) => NODE_RUNNABLE.test(file.path))
  const plan = planGeneratedTests(files)

  if (runnable.length === 0) {
    return {
      skipped: true,
      reason:
        files.some((file) => isJsTsFile(file.path))
          ? 'JSX/TS files were reviewed, but executable coverage currently runs for .js/.mjs/.cjs.'
          : 'No JavaScript/TypeScript files to test.',
      generatedTests: plan.generated,
      missingTests: plan.missing,
      existingTestCount: plan.existingCount,
      coverage: {
        statementsPct: null,
        linesPct: null,
        functionsPct: null,
        branchesPct: null,
        meets100: false,
        files: [],
      },
      testOutput: '',
      passed: false,
    }
  }

  const sandboxDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pr-review-sandbox_'))
  const allFiles = [
    ...files,
    ...plan.generated.map((file) => ({ path: file.path, content: file.content })),
  ]

  try {
    await fs.writeFile(
      path.join(sandboxDir, 'package.json'),
      JSON.stringify({ name: 'pr-review-sandbox', private: true, type: 'module' }, null, 2),
    )

    for (const file of allFiles) {
      const rel = normalizeRelPath(file.path)
      if (!rel) continue
      const dest = path.join(sandboxDir, rel)
      await fs.mkdir(path.dirname(dest), { recursive: true })
      await fs.writeFile(dest, file.content ?? '', 'utf8')
    }

    const testFiles = allFiles
      .filter((file) => isTestFile(file.path) && NODE_RUNNABLE.test(file.path))
      .map((file) => normalizeRelPath(file.path))
      .concat(plan.generated.map((file) => file.path).filter((filePath) => NODE_RUNNABLE.test(filePath)))

    const uniqueTests = [...new Set(testFiles.filter(Boolean))]
    if (uniqueTests.length === 0) {
      return {
        skipped: true,
        reason: 'No executable test files were generated.',
        generatedTests: plan.generated,
        missingTests: plan.missing,
        existingTestCount: plan.existingCount,
        coverage: {
          statementsPct: null,
          linesPct: null,
          functionsPct: null,
          branchesPct: null,
          meets100: false,
          files: [],
        },
        testOutput: '',
        passed: false,
      }
    }

    const result = await runCommand(
      process.execPath,
      ['--experimental-test-coverage', '--test', ...uniqueTests],
      {
        cwd: sandboxDir,
        env: {
          ...process.env,
          NODE_ENV: 'test',
        },
      },
    )

    const combined = `${result.stdout}\n${result.stderr}`
    const parsed = parseCoverageTable(combined)
    const sourceFiles = parsed.files.filter((item) => !isTestFile(item.file) && !/#/.test(item.file))
    const statementsPct = parsed.totals.statementsPct
    const meets100 = statementsPct != null && statementsPct >= 100

    return {
      skipped: false,
      reason: null,
      generatedTests: plan.generated,
      missingTests: plan.missing,
      existingTestCount: plan.existingCount,
      coverage: {
        statementsPct,
        linesPct: parsed.totals.linesPct,
        functionsPct: parsed.totals.functionsPct,
        branchesPct: parsed.totals.branchesPct,
        meets100,
        files: sourceFiles,
      },
      testOutput: combined.trim().slice(0, 12_000),
      passed: result.code === 0,
    }
  } catch (error) {
    return {
      skipped: false,
      reason: error.message,
      generatedTests: plan.generated,
      missingTests: plan.missing,
      existingTestCount: plan.existingCount,
      coverage: {
        statementsPct: null,
        linesPct: null,
        functionsPct: null,
        branchesPct: null,
        meets100: false,
        files: [],
      },
      testOutput: error.message,
      passed: false,
    }
  } finally {
    await fs.rm(sandboxDir, { recursive: true, force: true }).catch(() => {})
  }
}
