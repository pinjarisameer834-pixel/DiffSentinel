const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 }

export default function FindingList({ items, emptyLabel }) {
  if (!items?.length) {
    return <p className="empty-note">{emptyLabel}</p>
  }

  const sorted = [...items].sort(
    (a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9),
  )

  return (
    <ul className="finding-list">
      {sorted.map((item, index) => (
        <li key={item.id || `${item.file}-${item.line}-${item.rule || item.title}-${index}`} className="finding">
          <div className="finding-meta">
            <span className={`pill pill-${item.severity || 'info'}`}>{(item.severity || 'info').toUpperCase()}</span>
            <span className="finding-location">
              {item.file}:{item.line}
            </span>
            {item.rule ? <span className="finding-rule">{item.rule}</span> : null}
          </div>
          <h3>{item.title || item.message}</h3>
          {item.why ? <p className="finding-why">{item.why}</p> : null}
          {item.message && item.title ? <p>{item.message}</p> : null}
          {item.snippet ? <pre className="snippet">{item.snippet}</pre> : null}
          {item.suggestion || item.suggestedFix ? (
            <p className="finding-fix">
              <strong>Fix:</strong> {item.suggestion || item.suggestedFix}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  )
}
