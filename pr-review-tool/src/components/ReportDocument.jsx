import { downloadTextFile } from '../api.js'

function ScoreRing({ score, grade }) {
  const pct = Math.min(100, Math.max(0, score))
  const dash = (pct / 100) * 283

  return (
    <div className="score-ring">
      <svg viewBox="0 0 100 100" className="score-ring-svg">
        <circle cx="50" cy="50" r="45" className="score-ring-bg" />
        <circle
          cx="50"
          cy="50"
          r="45"
          className="score-ring-fill"
          style={{ strokeDasharray: `${dash} 283` }}
        />
      </svg>
      <div className="score-ring-label">
        <strong>{score}</strong>
        <span>Grade {grade}</span>
      </div>
    </div>
  )
}

export default function ReportDocument({ document: doc }) {
  if (!doc) return <p className="empty-note">No report document generated.</p>

  const { rating, improvementPlan, markdown } = doc

  return (
    <div className="report-doc">
      <div className="report-doc-header">
        <ScoreRing score={rating.overall} grade={rating.grade} />
        <div>
          <h3>Repo rating</h3>
          <p className="report-doc-verdict">{rating.verdict}</p>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => downloadTextFile('diffsentinel-report.md', markdown)}
          >
            Download full report (.md)
          </button>
        </div>
      </div>

      <div className="category-grid">
        {Object.entries(rating.categories).map(([key, value]) => (
          <div key={key} className="category-card">
            <span>{key.replace(/([A-Z])/g, ' $1').trim()}</span>
            <strong>{value}/100</strong>
            <div className="category-bar">
              <div className="category-bar-fill" style={{ width: `${value}%` }} />
            </div>
          </div>
        ))}
      </div>

      <h3 className="report-doc-heading">Step-by-step improvement plan</h3>
      <ol className="plan-list">
        {improvementPlan.map((item) => (
          <li key={item.step} className={`plan-item plan-priority--${item.priority.toLowerCase()}`}>
            <div className="plan-item-head">
              <span className="plan-step">Step {item.step}</span>
              <span className="plan-priority">{item.priority}</span>
            </div>
            <h4>{item.title}</h4>
            <p>{item.detail}</p>
            {item.files?.length ? (
              <p className="plan-files">
                Files: {item.files.join(', ')}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  )
}
