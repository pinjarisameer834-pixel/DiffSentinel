import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { generateReportDocument } from './reportDoc.js'

describe('generateReportDocument', () => {
  it('produces rating and improvement plan', () => {
    const doc = generateReportDocument({
      prDetails: { title: 'Demo PR' },
      agents: [
        { name: 'Code Review Agent', status: 'fail', findingCount: 2, correctedFileCount: 1 },
      ],
      summary: {
        fileCount: 3,
        requiredChangeCount: 5,
        lintCount: 4,
        sonarCount: 2,
        generatedTestCount: 3,
        coveragePct: 72,
        coverageMeets100: false,
        testsPassed: true,
      },
      requiredChanges: [
        { title: 'Dangerous eval() usage', file: 'src/auth.js', line: 5, severity: 'error' },
      ],
      lintIssues: [{ file: 'src/api.js', line: 2, rule: 'no-var' }],
      sonarIssues: [{ file: 'src/auth.js', line: 4, rule: 'sonarjs/no-eval' }],
      generatedTests: [{ path: 'src/auth.test.js' }],
      fixedFiles: [{ path: 'src/auth.js', content: 'fixed' }],
    })

    assert.ok(doc.rating.overall >= 0 && doc.rating.overall <= 100)
    assert.ok(doc.rating.grade)
    assert.ok(doc.improvementPlan.length >= 1)
    assert.match(doc.markdown, /DiffSentinel/)
    assert.match(doc.markdown, /Step-by-step improvement plan/)
  })

  it('scores security findings with the same classifier as the improvement plan', () => {
    const doc = generateReportDocument({
      summary: {
        requiredChangeCount: 2,
        lintCount: 0,
        sonarCount: 0,
        generatedTestCount: 0,
        coveragePct: 100,
        coverageMeets100: true,
        testsPassed: true,
      },
      requiredChanges: [
        {
          title: 'SQL injection risk',
          message: 'Unsanitized query concatenation',
          rule: 'sql-injection',
          file: 'src/db.js',
        },
        {
          title: 'Dangerous call',
          message: 'Avoid this API',
          rule: 'no-eval',
          file: 'src/auth.js',
        },
      ],
    })

    const securityStep = doc.improvementPlan.find((step) => step.title === 'Fix security vulnerabilities')
    assert.ok(securityStep)
    assert.match(securityStep.detail, /Resolve 2 security finding/)
    assert.equal(doc.rating.categories.security, 70)
  })

  it('scores code quality from code findings instead of subtracting lint and sonar from the combined total', () => {
    const combined = generateReportDocument({
      summary: {
        requiredChangeCount: 7,
        codeFindingCount: 2,
        lintCount: 4,
        sonarCount: 1,
        generatedTestCount: 0,
        coveragePct: 100,
        coverageMeets100: true,
        testsPassed: true,
      },
      requiredChanges: [
        { agent: 'code', title: 'Dangerous eval() usage', file: 'src/auth.js' },
        { agent: 'code', title: 'Possible hardcoded secret', file: 'src/auth.js' },
        { agent: 'lint', title: 'Unexpected var', file: 'src/api.js' },
        { agent: 'lint', title: 'Loose equality', file: 'src/api.js' },
        { agent: 'lint', title: 'Unexpected console statement', file: 'src/api.js' },
        { agent: 'lint', title: 'Empty block statement', file: 'src/api.js' },
        { agent: 'sonar', title: 'Cognitive complexity', file: 'src/api.js' },
      ],
    })

    assert.equal(combined.rating.categories.codeQuality, 84)

    const inconsistent = generateReportDocument({
      summary: {
        requiredChangeCount: 5,
        lintCount: 4,
        sonarCount: 2,
        generatedTestCount: 0,
        coveragePct: 100,
        coverageMeets100: true,
        testsPassed: true,
      },
      requiredChanges: [
        { title: 'Dangerous eval() usage', file: 'src/auth.js', line: 5, severity: 'error' },
      ],
    })

    assert.equal(inconsistent.rating.categories.codeQuality, 92)
  })
})
