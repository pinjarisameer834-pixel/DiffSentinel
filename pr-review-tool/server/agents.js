import { isJsTsFile, isTestFile } from './parseDiff.js'
import { lintFiles, autoFixedContent } from './lint.js'
import { heuristicReview, llmReview, applySimpleFixes } from './review.js'
import { runTestsAndCoverage } from './tests.js'

function cloneFiles(files) {
  return files.map((file) => ({ ...file }))
}

function mergeFixes(files, corrected) {
  if (!corrected?.length) return files
  const byPath = new Map(files.map((file) => [file.path, { ...file }]))
  for (const next of corrected) {
    const current = byPath.get(next.path)
    byPath.set(next.path, {
      ...(current || { path: next.path, source: 'agent' }),
      content: next.content,
    })
  }
  return [...byPath.values()]
}

function agentStatus(findings) {
  if (findings.some((item) => item.severity === 'error')) return 'fail'
  if (findings.length) return 'warn'
  return 'pass'
}

function applyEvalFix(content) {
  return content.replace(/\beval\s*\(\s*(['"`])([\s\S]*?)\1\s*\)/g, (_full, _quote, inner) => {
    const trimmed = inner.trim()
    if (/^console\./.test(trimmed)) return trimmed.replace(/console\.log/, 'console.info')
    return `undefined /* removed eval(${trimmed.slice(0, 48)}) */`
  })
}

function findMatchingBrace(source, openIndex) {
  let depth = 0
  for (let i = openIndex; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1
    if (source[i] === '}') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function rewriteDivideByZero(full, name, params, body) {
  const division = /return\s+[^/\n]+\/\s*([A-Za-z_$][\w$]*)/.exec(body)
  if (!division) return full
  const divisor = division[1]
  const escaped = escapeRegExp(divisor)
  const alreadyGuarded = new RegExp(
    `(?:Number\\(\\s*${escaped}\\s*\\)|(?<![\\w$])${escaped}(?![\\w$]))\\s*===?\\s*0|divide by zero`,
  )
  if (alreadyGuarded.test(body)) return full
  const guard = `\n  if (Number(${divisor}) === 0) {\n    throw new RangeError('Cannot divide by zero')\n  }`
  return `export function ${name}(${params}) {${guard}${body}}`
}

export function applyDivideByZeroFix(content) {
  const header = /export\s+function\s+(\w+)\s*\(([^)]*)\)\s*\{/g
  let result = ''
  let lastIndex = 0
  let match

  while ((match = header.exec(content))) {
    const openIndex = match.index + match[0].length - 1
    const closeIndex = findMatchingBrace(content, openIndex)
    if (closeIndex === -1) break

    const full = content.slice(match.index, closeIndex + 1)
    const body = content.slice(openIndex + 1, closeIndex)
    result += content.slice(lastIndex, match.index)
    result += rewriteDivideByZero(full, match[1], match[2], body)
    lastIndex = closeIndex + 1
    header.lastIndex = closeIndex + 1
  }

  return result + content.slice(lastIndex)
}

function applyEmptyCatchFix(content) {
  return content.replace(/catch\s*\(([^)]*)\)\s*\{\s*\}/g, 'catch ($1) {\n    console.error($1)\n  }')
}

function applyLogicAndSyntaxFixes(content) {
  let next = content
  next = applyEvalFix(next)
  next = applySimpleFixes(next)
  next = autoFixedContent(next)
  next = applyDivideByZeroFix(next)
  next = applyEmptyCatchFix(next)
  next = next.replace(/\bnew\s+Function\s*\(([^)]*)\)/g, '(() => { throw new Error("Function constructor removed") })')
  next = next.replace(/document\.write\s*\(([^)]*)\)/g, 'document.body.textContent = String($1)')
  if (!next.endsWith('\n')) next += '\n'
  return next
}

export async function runCodeReviewAgent(files, options) {
  const heuristic = heuristicReview(files)
  const llm = await llmReview(
    files,
    { agent: 'code-review' },
    options.apiKey,
    options.baseUrl,
    options.model,
  )

  const findings = [...heuristic.requiredChanges, ...llm.requiredChanges]
    .filter((item) => item.id !== 'missing-tests')
    .map((item) => ({ ...item, agent: 'code' }))

  const correctedFiles = []
  for (const file of files) {
    if (!isJsTsFile(file.path) || isTestFile(file.path)) continue
    const llmFile = llm.suggestions?.find((item) => item.file === file.path && item.after && item.after.includes('\n'))
    const content = applyLogicAndSyntaxFixes(llmFile?.after || file.content)
    if (content !== file.content) {
      correctedFiles.push({
        path: file.path,
        content,
        reason: 'Code Review Agent: logic, syntax, security, and correctness patches',
      })
    }
  }

  return {
    id: 'code',
    name: 'Code Review Agent',
    mission: 'Review logic and syntax, then return corrected source.',
    status: agentStatus(findings),
    findings,
    suggestions: heuristic.suggestions.concat(llm.suggestions || []),
    correctedFiles,
    llmError: llm.error,
  }
}

export async function runSonarAgent(files) {
  const { sonarIssues } = await lintFiles(files)
  const findings = sonarIssues.map((item) => ({
    ...item,
    title: item.message,
    suggestion: item.suggestedFix,
    agent: 'sonar',
  }))

  const correctedFiles = []
  for (const file of files) {
    if (!isJsTsFile(file.path) || isTestFile(file.path)) continue
    let content = file.content
    content = applyEvalFix(content)
    content = applySimpleFixes(content)
    if (content !== file.content) {
      correctedFiles.push({
        path: file.path,
        content,
        reason: 'Sonar Agent: security hotspots and code-smell auto-fixes',
      })
    }
  }

  return {
    id: 'sonar',
    name: 'Sonar Agent',
    mission: 'Find Sonar-style bugs and smells, then apply fixes.',
    status: agentStatus(findings),
    findings,
    correctedFiles,
  }
}

export async function runLintAgent(files) {
  const { lintIssues } = await lintFiles(files)
  const findings = lintIssues.map((item) => ({
    ...item,
    title: item.message,
    suggestion: item.suggestedFix,
    agent: 'lint',
  }))

  const correctedFiles = []
  for (const file of files) {
    if (!isJsTsFile(file.path)) continue
    const content = autoFixedContent(applySimpleFixes(file.content))
    if (content !== file.content) {
      correctedFiles.push({
        path: file.path,
        content,
        reason: 'Lint Agent: var/const, ===, and other style auto-fixes',
      })
    }
  }

  return {
    id: 'lint',
    name: 'Lint Agent',
    mission: 'Find lint issues and return lint-clean source.',
    status: agentStatus(findings),
    findings,
    correctedFiles,
  }
}

export async function runTestAgent(files) {
  const result = await runTestsAndCoverage(files)
  const findings = []

  if (result.missingTests) {
    findings.push({
      id: 'missing-tests',
      file: files.find((file) => isJsTsFile(file.path) && !isTestFile(file.path))?.path || files[0]?.path,
      line: 1,
      severity: 'error',
      title: 'No test cases found',
      message: 'The Test Agent generated unit tests for the changed modules.',
      suggestion: 'Download the generated tests and add them to the PR.',
      agent: 'tests',
    })
  }

  if (result.passed === false && !result.skipped) {
    findings.push({
      id: 'failing-tests',
      file: files[0]?.path || 'tests',
      line: 1,
      severity: 'error',
      title: 'Test run failed',
      message: 'Existing or generated tests failed. The agent kept generated tests so you can fix or extend them.',
      suggestion: 'Open the Tests tab, copy the generated file, and iterate on failing assertions.',
      agent: 'tests',
    })
  }

  if (!result.skipped && !result.coverage.meets100) {
    findings.push({
      id: 'coverage-gap',
      file: result.coverage.files.find((item) => !item.meets100)?.file || files[0]?.path,
      line: result.coverage.files.find((item) => !item.meets100)?.uncoveredLines[0] || 1,
      severity: 'error',
      title: `Coverage is ${result.coverage.statementsPct ?? 0}%, not 100%`,
      message: 'The Test Agent wrote extra cases; uncovered lines are listed in Coverage.',
      suggestion: 'Keep the generated tests and cover the remaining lines.',
      agent: 'tests',
    })
  }

  return {
    id: 'tests',
    name: 'Test Coverage Agent',
    mission: 'Run tests, measure coverage, write missing tests, and repair gaps.',
    status: result.skipped ? 'warn' : result.passed && result.coverage.meets100 ? 'pass' : 'fail',
    findings,
    correctedFiles: (result.generatedTests || []).map((file) => ({
      path: file.path,
      content: file.content,
      reason: 'Test Coverage Agent: generated or repaired tests',
    })),
    generatedTests: result.generatedTests || [],
    coverage: result.coverage,
    testOutput: result.testOutput,
    testsSkipped: result.skipped,
    skipReason: result.reason,
    testsPassed: result.passed,
  }
}

export async function runAgents(files, options) {
  const code = await runCodeReviewAgent(files, options)
  const sonarOriginal = await runSonarAgent(files)
  const lintOriginal = await runLintAgent(files)

  let current = mergeFixes(cloneFiles(files), code.correctedFiles)
  const sonarFixed = await runSonarAgent(current)
  current = mergeFixes(current, sonarFixed.correctedFiles)
  const lintFixed = await runLintAgent(current)
  current = mergeFixes(current, lintFixed.correctedFiles)

  const tests = await runTestAgent(current)
  current = mergeFixes(current, tests.correctedFiles)

  const sonar = { ...sonarOriginal, correctedFiles: sonarFixed.correctedFiles }
  const lint = { ...lintOriginal, correctedFiles: lintFixed.correctedFiles }

  const correctedFiles = current
    .filter((file) => {
      const original = files.find((item) => item.path === file.path)
      return !original || original.content !== file.content
    })
    .map((file) => ({
      path: file.path,
      content: file.content,
      reason: 'Merged output from Code, Sonar, Lint, and Test agents',
    }))

  return {
    agents: [code, sonar, lint, tests],
    correctedFiles,
    currentFiles: current,
    llmError: code.llmError || null,
  }
}
