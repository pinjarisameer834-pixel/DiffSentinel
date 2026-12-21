import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'

export default function AuthModal({ open, mode = 'login', onClose, onSuccess, message }) {
  const { login, signup } = useAuth()
  const [tab, setTab] = useState(mode)

  useEffect(() => {
    if (open) setTab(mode)
  }, [open, mode])
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  if (!open) return null

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      if (tab === 'signup') {
        await signup({ name, email, password })
      } else {
        await login({ email, password })
      }
      onSuccess?.()
      onClose()
    } catch (err) {
      setError(err.message || 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-overlay" role="dialog" aria-modal="true" aria-labelledby="auth-title">
      <button type="button" className="auth-backdrop" aria-label="Close" onClick={onClose} />
      <div className="auth-modal">
        <button type="button" className="auth-close" onClick={onClose} aria-label="Close">
          ×
        </button>

        <h2 id="auth-title">{tab === 'signup' ? 'Create your account' : 'Welcome back'}</h2>
        <p className="auth-sub">
          {message ||
            (tab === 'signup'
              ? 'Sign up to run PR reviews and download reports.'
              : 'Log in to start reviewing pull requests.')}
        </p>

        <div className="auth-tabs">
          <button
            type="button"
            className={tab === 'login' ? 'active' : ''}
            onClick={() => {
              setTab('login')
              setError('')
            }}
          >
            Log in
          </button>
          <button
            type="button"
            className={tab === 'signup' ? 'active' : ''}
            onClick={() => {
              setTab('signup')
              setError('')
            }}
          >
            Sign up
          </button>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          {tab === 'signup' ? (
            <label className="field">
              <span>Full name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                autoComplete="name"
                required
              />
            </label>
          ) : null}

          <label className="field">
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              autoComplete="email"
              required
            />
          </label>

          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min. 6 characters"
              autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
              minLength={6}
              required
            />
          </label>

          {error ? <p className="error-banner">{error}</p> : null}

          <button type="submit" className="btn btn--primary btn--large" disabled={loading}>
            {loading ? 'Please wait…' : tab === 'signup' ? 'Create account' : 'Log in'}
          </button>
        </form>
      </div>
    </div>
  )
}
