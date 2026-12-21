import { isJsTsFile } from './parseDiff.js'

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
}

function eachLine(source, fn) {
  const lines = source.split('\n')
  lines.forEach((text, index) => fn(text, index + 1))
}

function pushFinding(list, finding) {
  list.push({
    file: finding.file,
    line: finding.line || 1,
    column: finding.column || 1,
    rule: finding.rule,
    severity: finding.severity || 'warning',
    message: finding.message,
    suggestedFix: finding.suggestedFix || null,
  })
}

function collectStringLiterals(source) {
  const matches = []
  const regex = /(['"])((?:\\.|[^\\])*?)\1/g
  let match
  while ((match = regex.exec(source))) {
    const value = match[2]
    if (value.length < 8) continue
    if (/^(https?:|\/|\.)/.test(value)) continue
    matches.push({
      value,
      index: match.index,
      line: source.slice(0, match.index).split('\n').length,
    })
  }
  return matches
}

function functionBodies(source) {
  const bodies = []
  const regex =
    /(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/g
  let match
  while ((match = regex.exec(source))) {
    const start = match.index + match[0].length - 1
    let depth = 0
    for (let i = start; i < source.length; i += 1) {
      if (source[i] === '{') depth += 1
      if (source[i] === '}') {
        depth -= 1
        if (depth === 0) {
          bodies.push({
            name: match[1],
            body: source.slice(start, i + 1).replace(/\s+/g, ' ').trim(),
            line: source.slice(0, match.index).split('\n').length,
          })
          break
        }
      }
    }
  }
  return bodies
}

function cognitiveScore(source) {
  const keywords = /\b(if|else if|else|for|while|do|switch|case|catch|\?)\b/g
  let score = 0
  let match
  while ((match = keywords.exec(source))) {
    score += match[1] === 'else' ? 0 : 1
  }
  score += (source.match(/&&|\|\|/g) || []).length
  return score
}

function unusedBindings(source, filePath) {
  const findings = []
  const declared = []
  const declRe = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g
  let match
  while ((match = declRe.exec(source))) {
    declared.push({
      name: match[1],
      line: source.slice(0, match.index).split('\n').length,
    })
  }
  for (const binding of declared) {
    const uses = source.match(new RegExp(`\\b${binding.name}\\b`, 'g')) || []
    if (uses.length <= 1) {
      findings.push({
        file: filePath,
        line: binding.line,
        rule: 'no-unused-vars',
        severity: 'warning',
        message: `'${binding.name}' is assigned a value but never used.`,
        suggestedFix: `Remove '${binding.name}' or use it.`,
      })
    }
  }
  return findings
}

export function autoFixedContent(content) {
  let next = content
  next = next.replace(/\bvar\s+/g, 'let ')
  next = next.replace(/(?<![!<>=])==(?!=)/g, '===')
  next = next.replace(/(?<![!<>=])!=(?!=)/g, '!==')
  return next
}

export async function lintFiles(files) {
  const lintIssues = []
  const sonarIssues = []
  const fixedFiles = []
  const targets = files.filter((file) => isJsTsFile(file.path))

  for (const file of targets) {
    const source = file.content || ''
    const scanned = stripComments(source)

    eachLine(scanned, (text, line) => {
      if (/\bvar\s+/.test(text)) {
        pushFinding(lintIssues, {
          file: file.path,
          line,
          rule: 'no-var',
          severity: 'warning',
          message: 'Unexpected var, use let or const instead.',
          suggestedFix: 'Replace var with const or let.',
        })
      }
      if (/(?<![!<>=])[!=]=(?!=)/.test(text)) {
        pushFinding(lintIssues, {
          file: file.path,
          line,
          rule: 'eqeqeq',
          severity: 'warning',
          message: 'Expected === or !== and instead saw == or !=.',
          suggestedFix: 'Use strict equality (=== / !==).',
        })
      }
      if (/\beval\s*\(/.test(text)) {
        pushFinding(lintIssues, {
          file: file.path,
          line,
          rule: 'no-eval',
          severity: 'error',
          message: 'eval can be harmful.',
          suggestedFix: 'Remove eval and call a real function or JSON.parse.',
        })
        pushFinding(sonarIssues, {
          file: file.path,
          line,
          rule: 'sonarjs/no-eval',
          severity: 'error',
          message: 'eval is a security hotspot.',
          suggestedFix: 'Remove eval and use a safe alternative.',
        })
      }
      if (/\.innerHTML\s*=/.test(text)) {
        pushFinding(sonarIssues, {
          file: file.path,
          line,
          rule: 'sonarjs/no-inner-html',
          severity: 'error',
          message: 'Assigning to innerHTML is a security hotspot.',
          suggestedFix: 'Use textContent for plain text, or sanitize HTML first.',
        })
      }
      if (/new\s+Function\s*\(/.test(text)) {
        pushFinding(lintIssues, {
          file: file.path,
          line,
          rule: 'no-new-func',
          severity: 'error',
          message: 'The Function constructor is eval.',
          suggestedFix: 'Write a normal function instead of new Function().',
        })
      }
      if (/console\.(log|debug|info|warn|error)\s*\(/.test(text)) {
        pushFinding(lintIssues, {
          file: file.path,
          line,
          rule: 'no-console',
          severity: 'warning',
          message: 'Unexpected console statement.',
          suggestedFix: 'Remove the console call or guard it behind a debug flag.',
        })
      }
      if (/\bdebugger\b/.test(text)) {
        pushFinding(lintIssues, {
          file: file.path,
          line,
          rule: 'no-debugger',
          severity: 'error',
          message: 'Unexpected debugger statement.',
          suggestedFix: 'Remove debugger before merging.',
        })
      }
      if (/===\s*true|!==\s*false|==\s*true|!=\s*false/.test(text)) {
        pushFinding(sonarIssues, {
          file: file.path,
          line,
          rule: 'sonarjs/no-redundant-boolean',
          severity: 'warning',
          message: 'Redundant boolean literal in comparison.',
          suggestedFix: 'Use the boolean value directly instead of comparing to true/false.',
        })
      }
      if (/\bif\s*\([^)]*\)\s*\{?\s*if\s*\(/.test(text)) {
        pushFinding(sonarIssues, {
          file: file.path,
          line,
          rule: 'sonarjs/no-collapsible-if',
          severity: 'warning',
          message: 'Merge these nested if statements.',
          suggestedFix: 'Combine the conditions with &&.',
        })
      }
    })

    if (/\{\s*\}/.test(scanned)) {
      const empty = scanned.split('\n').findIndex((line) => /\{\s*\}/.test(line))
      pushFinding(lintIssues, {
        file: file.path,
        line: empty >= 0 ? empty + 1 : 1,
        rule: 'no-empty',
        severity: 'warning',
        message: 'Empty block statement.',
        suggestedFix: 'Handle the case or add a comment explaining why it is empty.',
      })
    }

    unusedBindings(scanned, file.path).forEach((item) => pushFinding(lintIssues, item))

    const complexity = cognitiveScore(scanned)
    if (complexity > 10) {
      pushFinding(sonarIssues, {
        file: file.path,
        line: 1,
        rule: 'sonarjs/cognitive-complexity',
        severity: 'warning',
        message: `Cognitive complexity of ${complexity} is above the 10 threshold.`,
        suggestedFix: 'Split the function into smaller helpers.',
      })
    }

    const strings = collectStringLiterals(scanned)
    const counts = new Map()
    for (const item of strings) {
      const list = counts.get(item.value) || []
      list.push(item)
      counts.set(item.value, list)
    }
    for (const [value, list] of counts) {
      if (list.length >= 3) {
        pushFinding(sonarIssues, {
          file: file.path,
          line: list[0].line,
          rule: 'sonarjs/no-duplicate-string',
          severity: 'warning',
          message: `string '${value}' is duplicated ${list.length} times.`,
          suggestedFix: 'Extract the repeated string into a named constant.',
        })
      }
    }

    const bodies = functionBodies(scanned)
    const seenBodies = new Map()
    for (const fn of bodies) {
      if (fn.body.length < 20) continue
      const prev = seenBodies.get(fn.body)
      if (prev) {
        pushFinding(sonarIssues, {
          file: file.path,
          line: fn.line,
          rule: 'sonarjs/no-identical-functions',
          severity: 'warning',
          message: `Function '${fn.name}' is identical to '${prev.name}'.`,
          suggestedFix: `Reuse '${prev.name}' instead of duplicating the body.`,
        })
      } else {
        seenBodies.set(fn.body, fn)
      }
    }

    if (/(?:if|else)\s*\{[^}]*\}[\s\S]*?(?:if|else)\s*\{[^}]*\}/.test(scanned)) {
      const branches = [...scanned.matchAll(/(?:if|else)\s*\{([^}]*)\}/g)].map((item) =>
        item[1].replace(/\s+/g, ' ').trim(),
      )
      if (branches.length >= 2 && branches.every((branch) => branch && branch === branches[0])) {
        pushFinding(sonarIssues, {
          file: file.path,
          line: 1,
          rule: 'sonarjs/no-all-duplicated-branches',
          severity: 'error',
          message: 'All branches in this conditional look the same.',
          suggestedFix: 'Remove the duplicate branch or change the differing path.',
        })
      }
    }

    const fixed = autoFixedContent(source)
    if (fixed !== source) {
      fixedFiles.push({
        path: file.path,
        content: fixed,
        reason: 'Auto-fix: var → let, == → ===, != → !==',
      })
    }
  }

  return { lintIssues, sonarIssues, fixedFiles }
}
