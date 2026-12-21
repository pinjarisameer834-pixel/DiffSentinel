import { useState } from 'react'
import FindingList from './FindingList.jsx'
import CoveragePanel from './CoveragePanel.jsx'
import CodeBlock from './CodeBlock.jsx'
import PrDetails from './PrDetails.jsx'
import AgentGrid from './AgentGrid.jsx'
import { downloadTextFile } from '../api.js'
import ReportDocument from './ReportDocument.jsx'

const TABS = [
  { id: 'report', label: 'Repo report' },
  { id: 'required', label: 'Required changes' },
  { id: 'corrected', label: 'Corrected code' },
  { id: 'lint', label: 'Lint' },
  { id: 'sonar', label: 'Sonar' },
  { id: 'tests', label: 'Tests' },
  { id: 'coverage', label: 'Coverage' },
  { id: 'files', label: 'Files' },
]

const TAB_BY_AGENT = {
  code: 'required',
  sonar: 'sonar',
  lint: 'lint',
  tests: 'tests',
}

function Stat({ label, value, warn }) {
  return (
    <div className={`stat ${warn ? 'stat-warn' : ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

function downloadAllCorrected(files) {
  const bundle = files
    .map((file) => `===== ${file.path} =====\n${file.content}\n`)
    .join('\n')
  downloadTextFile('corrected-code.txt', bundle)
}

export default function ReviewReport({ report, onReset }) {
  const [tab, setTab] = useState('report')
  const summary = report.summary || {}
  const rating = report.reportDocument?.rating

  return (
    <div className="report">
      <div className="report-toolbar">
        <div>
          <h2>Review complete</h2>
          <p className="muted">
            {summary.fileCount} file(s) reviewed · corrected code ready to download
          </p>
        </div>
        <button type="button" className="ghost-button" onClick={onReset}>
          New review
        </button>
      </div>

      {summary.llmError ? <p className="error-banner">LLM: {summary.llmError}</p> : null}

      <PrDetails details={report.prDetails} />
      <AgentGrid agents={report.agents} onSelect={(id) => setTab(TAB_BY_AGENT[id] || 'required')} />

      <section className="overview-strip">
        {rating ? (
          <Stat label="Repo score" value={`${rating.overall}/100 (${rating.grade})`} warn={rating.overall < 80} />
        ) : null}
        <Stat
          label="Coverage"
          value={summary.coveragePct == null ? 'n/a' : `${summary.coveragePct}%`}
          warn={!summary.coverageMeets100}
        />
        <Stat label="Findings" value={summary.requiredChangeCount ?? 0} warn={summary.requiredChangeCount > 0} />
        <Stat label="Lint" value={summary.lintCount ?? 0} warn={summary.lintCount > 0} />
        <Stat label="Sonar" value={summary.sonarCount ?? 0} warn={summary.sonarCount > 0} />
        <Stat label="Generated tests" value={summary.generatedTestCount ?? 0} />
        <Stat
          label="100% coverage"
          value={summary.coverageMeets100 ? 'Yes' : 'No'}
          warn={!summary.coverageMeets100}
        />
      </section>

      <div className="tabs" role="tablist">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            className={tab === item.id ? 'tab active' : 'tab'}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section className="card tab-panel">
        {tab === 'report' ? (
          <ReportDocument document={report.reportDocument} />
        ) : null}

        {tab === 'required' ? (
          <FindingList
            items={report.requiredChanges}
            emptyLabel="No required changes. The agents did not flag blocking issues."
          />
        ) : null}

        {tab === 'corrected' ? (
          <div className="stack">
            {!report.fixedFiles?.length ? (
              <p className="empty-note">No corrected files. The original source already passed the agents.</p>
            ) : (
              <>
                <div className="form-row">
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() => downloadAllCorrected(report.fixedFiles)}
                  >
                    Download all corrected code
                  </button>
                </div>
                {report.fixedFiles.map((file) => (
                  <CodeBlock
                    key={file.path}
                    title={`${file.path} — ${file.reason}`}
                    filename={file.path.split('/').pop()}
                    content={file.content}
                  />
                ))}
              </>
            )}
          </div>
        ) : null}

        {tab === 'lint' ? (
          <FindingList items={report.lintIssues} emptyLabel="Lint Agent found no issues." />
        ) : null}

        {tab === 'sonar' ? (
          <FindingList items={report.sonarIssues} emptyLabel="Sonar Agent found no issues." />
        ) : null}

        {tab === 'tests' ? (
          <div className="stack">
            {!report.generatedTests?.length ? (
              <p className="empty-note">
                No generated tests. Existing tests were used, or there was no JS/TS source.
              </p>
            ) : (
              report.generatedTests.map((file) => (
                <CodeBlock
                  key={file.path}
                  title={file.path}
                  filename={file.path.split('/').pop()}
                  content={file.content}
                />
              ))
            )}
          </div>
        ) : null}

        {tab === 'coverage' ? (
          <CoveragePanel
            coverage={report.coverage}
            testsPassed={summary.testsPassed}
            testOutput={report.testOutput}
            skipped={report.testsSkipped}
            skipReason={report.skipReason}
          />
        ) : null}

        {tab === 'files' ? (
          <div className="stack">
            {!report.files?.length ? (
              <p className="empty-note">No files were reconstructed.</p>
            ) : (
              report.files.map((file) => (
                <CodeBlock
                  key={file.path}
                  title={`${file.path} (${file.source}, ${file.bytes} bytes)`}
                  filename={file.path.split('/').pop()}
                  content={file.preview || ''}
                />
              ))
            )}
          </div>
        ) : null}
      </section>
    </div>
  )
}
