const AGENT_META = {
  code: { icon: 'brain', color: 'violet' },
  sonar: { icon: 'shield', color: 'cyan' },
  lint: { icon: 'spark', color: 'amber' },
  tests: { icon: 'test', color: 'green' },
}

const STATUS_LABEL = {
  pass: 'All clear',
  warn: 'Needs attention',
  fail: 'Issues found',
}

export default function AgentGrid({ agents = [], onSelect }) {
  if (!agents.length) return null

  return (
    <section className="agent-grid">
      {agents.map((agent) => {
        const meta = AGENT_META[agent.id] || { icon: 'spark', color: 'violet' }
        return (
          <button
            key={agent.id}
            type="button"
            className={`agent-card agent-${agent.status || 'warn'} agent-card--${meta.color}`}
            onClick={() => onSelect?.(agent.id)}
          >
            <span className={`agent-card-icon icon-${meta.icon}`} aria-hidden="true" />
            <span className="agent-status">{STATUS_LABEL[agent.status] || agent.status}</span>
            <h3>{agent.name}</h3>
            <p>{agent.mission}</p>
            <p className="muted">
              {agent.findingCount} finding(s) · {agent.correctedFileCount} fix(es)
            </p>
          </button>
        )
      })}
    </section>
  )
}
