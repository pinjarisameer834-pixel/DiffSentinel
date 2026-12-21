import { useState } from 'react'
import { copyText, downloadTextFile } from '../api.js'

export default function CodeBlock({ title, content, filename }) {
  const [copied, setCopied] = useState(false)

  async function handleCopy() {
    await copyText(content)
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <article className="code-card">
      <header className="code-card-header">
        <h3>{title}</h3>
        <div className="code-card-actions">
          <button type="button" className="ghost-button" onClick={handleCopy}>
            {copied ? 'Copied' : 'Copy'}
          </button>
          {filename ? (
            <button
              type="button"
              className="ghost-button"
              onClick={() => downloadTextFile(filename, content)}
            >
              Download
            </button>
          ) : null}
        </div>
      </header>
      <pre>
        <code>{content}</code>
      </pre>
    </article>
  )
}
