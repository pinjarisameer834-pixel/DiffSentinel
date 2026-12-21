import { mergeInputFiles, isJsTsFile } from './parseDiff.js'
import { fetchPullRequest } from './prFetch.js'
import { runAgents } from './agents.js'
import { generateReportDocument } from './reportDoc.js'

export async function runPipeline({
  diff,
  files,
  prUrl,
  gitToken,
  apiKey,
  apiBaseUrl,
  model,
}) {
  let prDetails = null
  let incomingDiff = diff || ''
  let incomingFiles = Array.isArray(files) ? [...files] : []

  if (prUrl) {
    const fetched = await fetchPullRequest(
      prUrl,
      gitToken || process.env.GITHUB_TOKEN || process.env.GITLAB_TOKEN || process.env.GIT_TOKEN || '',
    )
    prDetails = fetched.details
    if (fetched.diff) incomingDiff = [incomingDiff, fetched.diff].filter(Boolean).join('\n')
    if (fetched.files?.length) incomingFiles = [...fetched.files, ...incomingFiles]
  }

  const parsedFiles = mergeInputFiles(incomingDiff, incomingFiles)
  if (parsedFiles.length === 0) {
    const error = new Error('Provide a PR link, a unified diff, or at least one uploaded file.')
    error.status = 400
    throw error
  }

  const agentRun = await runAgents(parsedFiles, {
    apiKey: apiKey || process.env.OPENAI_API_KEY || '',
    baseUrl: apiBaseUrl || process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
    model: model || process.env.OPENAI_MODEL || 'gpt-4o-mini',
  })

  const [code, sonar, lint, tests] = agentRun.agents
  const requiredChanges = agentRun.agents.flatMap((agent) => agent.findings || [])

  const baseReport = {
    prDetails,
    agents: agentRun.agents.map((agent) => ({
      id: agent.id,
      name: agent.name,
      mission: agent.mission,
      status: agent.status,
      findingCount: agent.findings?.length || 0,
      correctedFileCount: agent.correctedFiles?.length || 0,
    })),
    summary: {
      fileCount: parsedFiles.length,
      jsFileCount: parsedFiles.filter((file) => isJsTsFile(file.path)).length,
      requiredChangeCount: requiredChanges.length,
      codeFindingCount: code.findings.length,
      suggestionCount: code.suggestions?.length || 0,
      lintCount: lint.findings.length,
      sonarCount: sonar.findings.length,
      generatedTestCount: tests.generatedTests?.length || 0,
      coveragePct: tests.coverage?.statementsPct ?? null,
      coverageMeets100: Boolean(tests.coverage?.meets100),
      testsPassed: tests.testsPassed,
      llmError: agentRun.llmError,
    },
    files: parsedFiles.map((file) => ({
      path: file.path,
      source: file.source,
      bytes: Buffer.byteLength(file.content || '', 'utf8'),
      preview: file.content || '',
    })),
    requiredChanges,
    suggestions: code.suggestions || [],
    lintIssues: lint.findings,
    sonarIssues: sonar.findings,
    generatedTests: tests.generatedTests || [],
    fixedFiles: agentRun.correctedFiles,
    coverage: tests.coverage,
    testOutput: tests.testOutput,
    testsSkipped: tests.testsSkipped,
    skipReason: tests.skipReason,
  }

  const reportDocument = generateReportDocument(baseReport)

  return {
    ...baseReport,
    reportDocument,
  }
}
