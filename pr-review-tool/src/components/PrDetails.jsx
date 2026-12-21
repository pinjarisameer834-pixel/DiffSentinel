export default function PrDetails({ details }) {
  if (!details) return null

  const facts = [
    ['PR', `#${details.number}`],
    ['State', details.draft ? 'draft' : details.state],
    ['Author', details.author || '—'],
    ['Base', details.base || '—'],
    ['Head', details.head || '—'],
    ['Files', details.changedFiles ?? '—'],
    ['+ / −', `${details.additions ?? 0} / ${details.deletions ?? 0}`],
    ['Commits', details.commits ?? '—'],
  ]

  return (
    <section className="card pr-details">
      <p className="muted">{details.provider === 'gitlab' ? 'Merge request' : 'Pull request'}</p>
      <h2>
        {details.url ? (
          <a href={details.url} target="_blank" rel="noreferrer">
            {details.title}
          </a>
        ) : (
          details.title
        )}
      </h2>
      {details.body ? <p className="pr-body">{details.body}</p> : null}
      <dl className="pr-facts">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
