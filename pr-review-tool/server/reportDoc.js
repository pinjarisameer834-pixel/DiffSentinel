function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n))
}

function grade(score) {
  if (score >= 90) return 'A'
  if (score >= 80) return 'B'
  if (score >= 70) return 'C'
  if (score >= 60) return 'D'
  return 'F'
}

function categoryScore(base, penaltyPerIssue, count, maxPenalty = 40) {
  const safeCount = Math.max(0, count)
  return clamp(base - Math.min(safeCount * penaltyPerIssue, maxPenalty), 0, 100)
}

function countCodeQualityFindings(report, summary) {
  if (summary.codeFindingCount != null) {
    return Math.max(0, Number(summary.codeFindingCount) || 0)
  }

  const changes = report.requiredChanges || []
  if (changes.some((finding) => finding.agent)) {
    return changes.filter((finding) => finding.agent === 'code').length
  }
  if (changes.length) return changes.length

  const findingCount = summary.requiredChangeCount || 0
  const lintCount = summary.lintCount || 0
  const sonarCount = summary.sonarCount || 0
  return Math.max(0, findingCount - lintCount - sonarCount)
}

const SECURITY_FINDING = /eval|secret|innerHTML|xss|password|token|injection/i

function isSecurityFinding(finding) {
  return SECURITY_FINDING.test(
    `${finding.title || ''} ${finding.message || ''} ${finding.rule || ''}`,
  )
}

function buildSteps(report, categories) {
  const steps = []
  let n = 1

  const securityFindings = (report.requiredChanges || []).filter(isSecurityFinding)
  if (securityFindings.length) {
    steps.push({
      step: n++,
      priority: 'Critical',
      title: 'Fix security vulnerabilities',
      detail: `Resolve ${securityFindings.length} security finding(s): remove eval(), hardcoded secrets, and unsafe innerHTML usage.`,
      files: [...new Set(securityFindings.map((f) => f.file))],
    })
  }

  if ((report.sonarIssues || []).length) {
    steps.push({
      step: n++,
      priority: 'High',
      title: 'Resolve Sonar code smells',
      detail: `Address ${report.sonarIssues.length} Sonar issue(s). Use the Sonar Agent corrected files or apply suggested fixes.`,
      files: [...new Set(report.sonarIssues.map((f) => f.file))],
    })
  }

  if ((report.lintIssues || []).length) {
    steps.push({
      step: n++,
      priority: 'High',
      title: 'Clean up lint violations',
      detail: `Fix ${report.lintIssues.length} lint issue(s): replace var with const/let, use === , and remove console statements.`,
      files: [...new Set(report.lintIssues.map((f) => f.file))],
    })
  }

  if ((report.generatedTests || []).length || !report.summary?.coverageMeets100) {
    steps.push({
      step: n++,
      priority: 'Medium',
      title: 'Add and stabilise test coverage',
      detail: report.summary?.coverageMeets100
        ? 'Download generated tests and commit them alongside source changes.'
        : `Coverage is ${report.summary?.coveragePct ?? 0}%. Add tests for uncovered lines listed in the coverage report. Target: 100%.`,
      files: (report.generatedTests || []).map((f) => f.path),
    })
  }

  if ((report.fixedFiles || []).length) {
    steps.push({
      step: n++,
      priority: 'Medium',
      title: 'Apply agent-corrected code',
      detail: `Review and merge ${report.fixedFiles.length} corrected file(s) from the Code, Sonar, and Lint agents.`,
      files: report.fixedFiles.map((f) => f.path),
    })
  }

  if (categories.codeQuality < 80) {
    steps.push({
      step: n++,
      priority: 'Medium',
      title: 'Improve code quality & logic',
      detail: 'Refactor complex functions, add error handling for fetch/API calls, and remove TODO markers before merge.',
      files: [],
    })
  }

  if (steps.length === 0) {
    steps.push({
      step: 1,
      priority: 'Low',
      title: 'Ready to merge',
      detail: 'No blocking issues found. Run your CI pipeline and request a final human review.',
      files: [],
    })
  }

  return steps
}

export function generateReportDocument(report) {
  const summary = report.summary || {}
  const lintCount = summary.lintCount || 0
  const sonarCount = summary.sonarCount || 0
  const findingCount = summary.requiredChangeCount || 0
  const coverage = summary.coveragePct ?? 0
  const coverageMeets = summary.coverageMeets100
  const testsPassed = summary.testsPassed
  const generatedTests = summary.generatedTestCount || 0

  const securityCount = (report.requiredChanges || []).filter(isSecurityFinding).length

  const categories = {
    codeQuality: categoryScore(100, 8, countCodeQualityFindings(report, summary), 35),
    security: categoryScore(100, 15, securityCount, 45),
    sonar: categoryScore(100, 6, sonarCount, 40),
    lint: categoryScore(100, 5, lintCount, 35),
    tests: testsPassed && generatedTests === 0 ? 85 : testsPassed ? 90 : 50,
    coverage: coverageMeets ? 100 : clamp(Math.round(coverage), 0, 100),
  }

  const weights = { codeQuality: 0.2, security: 0.25, sonar: 0.15, lint: 0.1, tests: 0.15, coverage: 0.15 }
  const overall = Math.round(
    Object.entries(weights).reduce((sum, [key, w]) => sum + categories[key] * w, 0),
  )

  const steps = buildSteps(report, categories)
  const generatedAt = new Date().toISOString()
  const prTitle = report.prDetails?.title || 'Local scan'
  const fileCount = summary.fileCount || 0

  const markdown = `# DiffSentinel — Codebase Assessment Report

**Generated:** ${generatedAt}  
**Scope:** ${prTitle}  
**Files scanned:** ${fileCount}

---

## Overall rating

| Metric | Value |
|--------|-------|
| **Score** | **${overall} / 100** |
| **Grade** | **${grade(overall)}** |
| **Verdict** | ${overall >= 80 ? 'Good — minor fixes recommended' : overall >= 60 ? 'Needs work before merge' : 'Critical issues — do not merge yet'} |

---

## Category breakdown

| Category | Score | Status |
|----------|-------|--------|
| Code quality | ${categories.codeQuality}/100 | ${categories.codeQuality >= 80 ? 'Pass' : 'Review'} |
| Security | ${categories.security}/100 | ${categories.security >= 80 ? 'Pass' : 'Fail'} |
| Sonar | ${categories.sonar}/100 | ${categories.sonar >= 80 ? 'Pass' : 'Review'} |
| Lint | ${categories.lint}/100 | ${categories.lint >= 80 ? 'Pass' : 'Review'} |
| Tests | ${categories.tests}/100 | ${testsPassed ? 'Pass' : 'Fail'} |
| Coverage | ${categories.coverage}/100 | ${coverageMeets ? 'Pass (100%)' : 'Below target'} |

---

## Scan summary

- Required changes: **${findingCount}**
- Lint issues: **${lintCount}**
- Sonar issues: **${sonarCount}**
- Generated tests: **${generatedTests}**
- Statement coverage: **${summary.coveragePct ?? 'n/a'}%**

---

## Step-by-step improvement plan

${steps
  .map(
    (s) => `### Step ${s.step} — ${s.title} (${s.priority})

${s.detail}${s.files.length ? `\n\n**Files:** ${s.files.join(', ')}` : ''}`,
  )
  .join('\n\n')}

---

## Agent results

${(report.agents || [])
  .map((a) => `- **${a.name}:** ${a.status.toUpperCase()} — ${a.findingCount} finding(s), ${a.correctedFileCount} fix(es)`)
  .join('\n')}

---

*Report produced by DiffSentinel AI agents. Use corrected code and generated tests from the dashboard.*
`

  return {
    rating: {
      overall,
      grade: grade(overall),
      verdict:
        overall >= 80
          ? 'Good — minor fixes recommended'
          : overall >= 60
            ? 'Needs work before merge'
            : 'Critical issues — do not merge yet',
      categories,
    },
    improvementPlan: steps,
    markdown,
    generatedAt,
  }
}
