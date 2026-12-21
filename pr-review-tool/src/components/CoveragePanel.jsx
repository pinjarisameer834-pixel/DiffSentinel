export default function CoveragePanel({ coverage, testsPassed, testOutput, skipped, skipReason }) {
  if (skipped) {
    return <p className="empty-note">{skipReason || 'Coverage was skipped.'}</p>
  }

  const pct = coverage?.statementsPct
  const files = coverage?.files || []

  return (
    <div className="coverage-panel">
      <div className="coverage-hero">
        <div>
          <p className="muted">Statement coverage</p>
          <p className={`coverage-pct ${coverage?.meets100 ? 'ok' : 'fail'}`}>
            {pct == null ? 'n/a' : `${pct}%`}
          </p>
        </div>
        <div className="coverage-stats">
          <p>Lines: {coverage?.linesPct == null ? 'n/a' : `${coverage.linesPct}%`}</p>
          <p>Functions: {coverage?.functionsPct == null ? 'n/a' : `${coverage.functionsPct}%`}</p>
          <p>Branches: {coverage?.branchesPct == null ? 'n/a' : `${coverage.branchesPct}%`}</p>
          <p>Tests: {testsPassed ? 'passed' : 'failed or incomplete'}</p>
          <p>100% bar: {coverage?.meets100 ? 'met' : 'not met'}</p>
        </div>
      </div>

      {files.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>File</th>
                <th>Coverage</th>
                <th>100%</th>
                <th>Uncovered lines</th>
              </tr>
            </thead>
            <tbody>
              {files.map((file) => (
                <tr key={file.file}>
                  <td>{file.file}</td>
                  <td>{file.statementsPct}%</td>
                  <td>{file.meets100 ? 'Yes' : 'No'}</td>
                  <td>{file.uncoveredLines?.length ? file.uncoveredLines.join(', ') : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty-note">No per-file coverage data. Check the test output below.</p>
      )}

      {testOutput ? (
        <details className="output-details">
          <summary>Test runner output</summary>
          <pre>{testOutput}</pre>
        </details>
      ) : null}
    </div>
  )
}
