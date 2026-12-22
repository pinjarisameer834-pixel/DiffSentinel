import { useEffect, useState } from 'react'
import { SAMPLE_DIFF, REVIEW_STEPS } from '../sampleDiff.js'

const STEP_LABELS = {
  parse: 'Reading input',
  code: 'Code review',
  sonar: 'Sonar scan',
  lint: 'Lint check',
  tests: 'Tests & coverage',
  report: 'Generating report',
}

const INPUT_TABS = [
  { id: 'pr', label: 'PR link', icon: 'link' },
  { id: 'files', label: 'Import files', icon: 'folder' },
  { id: 'diff', label: 'Paste diff', icon: 'diff' },
]

export default function ReviewForm({ onSubmit, loading, error, onLoadSample }) {
  const [inputTab, setInputTab] = useState('pr')
  const [prUrl, setPrUrl] = useState('')
  const [gitToken, setGitToken] = useState('')
  const [diff, setDiff] = useState('')
  const [files, setFiles] = useState([])
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [apiBaseUrl, setApiBaseUrl] = useState('')
  const [activeStep, setActiveStep] = useState(0)

  useEffect(() => {
    if (!loading) {
      setActiveStep(0)
      return undefined
    }
    setActiveStep(0)
    const timer = setInterval(() => {
      setActiveStep((current) => Math.min(current + 1, REVIEW_STEPS.length - 1))
    }, 1400)
    return () => clearInterval(timer)
  }, [loading])

  async function readFileList(list) {
    const next = []
    for (const file of list) {
      if (file.size > 1_500_000) continue
      try {
        const content = await file.text()
        if (content.includes('\u0000')) continue
        next.push({ path: file.webkitRelativePath || file.name, content })
      } catch {
        // skip
      }
    }
    setFiles(next)
  }

  function handleSubmit(event) {
    event.preventDefault()
    onSubmit({ prUrl, gitToken, diff, files, apiKey, apiBaseUrl })
  }

  return (
    <form className="review-form" onSubmit={handleSubmit}>
      <section className="card card--sample" id="sample">
        <div className="sample-banner">
          <div>
            <h3>Demo test data</h3>
            <p>
              Includes hardcoded secrets, eval, XSS, lint violations, Sonar smells, and zero tests —
              verify all agents without scanning your own repo.
            </p>
          </div>
          <button type="button" className="btn btn--primary" onClick={onLoadSample} disabled={loading}>
            Run demo scan
          </button>
        </div>
      </section>

      <div className="input-tabs" role="tablist">
        {INPUT_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={inputTab === tab.id}
            className={`input-tab ${inputTab === tab.id ? 'active' : ''}`}
            onClick={() => setInputTab(tab.id)}
          >
            <span className={`input-tab-icon icon-${tab.icon}`} aria-hidden="true" />
            {tab.label}
          </button>
        ))}
      </div>

      {inputTab === 'pr' ? (
        <section className="card">
          <div className="card-head">
            <span className="card-icon icon-link" aria-hidden="true" />
            <div>
              <h2>Paste PR link</h2>
              <p>GitHub pull request or GitLab merge request URL</p>
            </div>
          </div>
          <label className="field">
            <span>PR / MR URL</span>
            <input
              type="url"
              value={prUrl}
              onChange={(e) => setPrUrl(e.target.value)}
              placeholder="https://github.com/org/repo/pull/123"
            />
          </label>
          <label className="field">
            <span>Git token <em className="field-hint">optional for public repos, required for private</em></span>
            <input
              type="password"
              autoComplete="off"
              value={gitToken}
              onChange={(e) => setGitToken(e.target.value)}
              placeholder="ghp_... or glpat-..."
            />
          </label>
        </section>
      ) : null}

      {inputTab === 'files' ? (
        <section className="card">
          <div className="card-head">
            <span className="card-icon icon-folder" aria-hidden="true" />
            <div>
              <h2>Import files</h2>
              <p>Upload changed source files or an entire folder</p>
            </div>
          </div>
          <div className="upload-zone">
            <div className="upload-actions">
              <label className="upload-btn">
                <span className="upload-btn-icon icon-file" aria-hidden="true" />
                <span>Select files</span>
                <input type="file" multiple onChange={(e) => readFileList(e.target.files)} />
              </label>
              <label className="upload-btn">
                <span className="upload-btn-icon icon-folder" aria-hidden="true" />
                <span>Select folder</span>
                <input type="file" multiple webkitdirectory="" directory="" onChange={(e) => readFileList(e.target.files)} />
              </label>
            </div>
            {files.length ? (
              <p className="upload-status">{files.length} file(s) ready</p>
            ) : (
              <p className="upload-hint">Click to browse files or folders</p>
            )}
          </div>
        </section>
      ) : null}

      {inputTab === 'diff' ? (
        <section className="card">
          <div className="card-head">
            <span className="card-icon icon-diff" aria-hidden="true" />
            <div>
              <h2>Paste unified diff</h2>
              <p>Standard git diff output from your PR</p>
            </div>
          </div>
          <label className="field">
            <span>Diff content</span>
            <textarea
              value={diff}
              onChange={(e) => setDiff(e.target.value)}
              placeholder="diff --git a/src/file.js b/src/file.js"
              rows={12}
              spellCheck={false}
            />
          </label>
          <button type="button" className="btn btn--ghost" onClick={() => setDiff(SAMPLE_DIFF)}>
            Load sample diff
          </button>
        </section>
      ) : null}

      <section className="agents-preview" id="agents">
        <h3>Four AI agents review your code</h3>
        <div className="agents-preview-grid">
          <article><span className="agent-preview-icon icon-brain" aria-hidden="true" /><strong>Code</strong><p>Logic & syntax</p></article>
          <article><span className="agent-preview-icon icon-shield" aria-hidden="true" /><strong>Sonar</strong><p>Security & smells</p></article>
          <article><span className="agent-preview-icon icon-spark" aria-hidden="true" /><strong>Lint</strong><p>Style & rules</p></article>
          <article><span className="agent-preview-icon icon-test" aria-hidden="true" /><strong>Tests</strong><p>Coverage & fixes</p></article>
        </div>
      </section>

      <section className="card card--subtle">
        <button type="button" className="advanced-toggle" onClick={() => setShowAdvanced((o) => !o)} aria-expanded={showAdvanced}>
          <span>Advanced — optional AI boost</span>
          <span className="advanced-chevron">{showAdvanced ? '−' : '+'}</span>
        </button>
        {showAdvanced ? (
          <div className="advanced-panel">
            <p>OpenAI-compatible key for deeper logic review. Session only.</p>
            <label className="field"><span>API key</span><input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="sk-..." /></label>
            <label className="field"><span>Base URL</span><input type="url" value={apiBaseUrl} onChange={(e) => setApiBaseUrl(e.target.value)} placeholder="https://api.openai.com/v1" /></label>
          </div>
        ) : null}
      </section>

      {error ? <p className="error-banner">{error}</p> : null}

      {loading ? (
        <div className="progress-panel">
          <p className="progress-title">Agents are working…</p>
          <ol className="progress-steps">
            {REVIEW_STEPS.map((step, index) => (
              <li key={step} className={index <= activeStep ? 'active' : ''}>
                <span className="step-dot" />
                {STEP_LABELS[step]}
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      <button type="submit" className="btn btn--primary btn--large" disabled={loading}>
        {loading ? (<><span className="btn-spinner" />Reviewing…</>) : 'Start review →'}
      </button>
    </form>
  )
}
