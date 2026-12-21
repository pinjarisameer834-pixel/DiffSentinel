import { useRef, useState } from 'react'
import './App.css'
import Navbar from './components/Navbar.jsx'
import Hero from './components/Hero.jsx'
import ReviewForm from './components/ReviewForm.jsx'
import ReviewReport from './components/ReviewReport.jsx'
import AuthModal from './components/AuthModal.jsx'
import { reviewPullRequest } from './api.js'
import { useAuth } from './context/AuthContext.jsx'
import { APP_DESCRIPTION, APP_FOOTER } from './brand.js'
import { SAMPLE_DIFF } from './sampleDiff.js'

function App() {
  const { user, booting, isAuthenticated, logout } = useAuth()
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [authModal, setAuthModal] = useState({ open: false, mode: 'login', message: '' })
  const [pendingAction, setPendingAction] = useState(null)
  const reviewRef = useRef(null)

  function goHome() {
    setReport(null)
    setLoading(false)
    setError('')
    setAuthModal({ open: false, mode: 'login', message: '' })
    setPendingAction(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function openAuth(mode, message, afterAuth) {
    setAuthModal({ open: true, mode, message })
    setPendingAction(() => afterAuth || null)
  }

  function requireAuth(action, message) {
    if (isAuthenticated) {
      action()
      return
    }
    openAuth('login', message || 'Log in or sign up to start a review.', action)
  }

  function handleAuthSuccess() {
    const action = pendingAction
    setPendingAction(null)
    if (action) action()
  }

  async function handleSubmit(payload) {
    if (!isAuthenticated) {
      openAuth('login', 'Log in to run this review.', () => handleSubmit(payload))
      return
    }

    setLoading(true)
    setError('')
    try {
      const next = await reviewPullRequest(payload)
      setReport(next)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError(err.message || 'Review failed')
    } finally {
      setLoading(false)
    }
  }

  function scrollToReview() {
    requireAuth(
      () => reviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      'Create an account or log in before starting a review.',
    )
  }

  function handleTrySample() {
    requireAuth(
      () =>
        handleSubmit({
          prUrl: '',
          gitToken: '',
          diff: SAMPLE_DIFF,
          files: [],
          apiKey: '',
          apiBaseUrl: '',
        }),
      'Log in to run the demo scan with test data.',
    )
  }

  if (booting) {
    return (
      <div className="app app--loading">
        <p>Loading DiffSentinel…</p>
      </div>
    )
  }

  return (
    <div className="app">
      <Navbar
        compact={Boolean(report)}
        user={user}
        onGoHome={goHome}
        onLogin={() => openAuth('login')}
        onSignup={() => openAuth('signup')}
        onLogout={async () => {
          await logout()
          goHome()
        }}
        onStartReview={scrollToReview}
      />

      <AuthModal
        open={authModal.open}
        mode={authModal.mode}
        message={authModal.message}
        onClose={() => {
          setAuthModal({ open: false, mode: 'login', message: '' })
          setPendingAction(null)
        }}
        onSuccess={handleAuthSuccess}
      />

      {!report ? (
        <>
          <Hero onStartReview={scrollToReview} onTrySample={handleTrySample} />

          <section className="social-proof" id="features">
            <p>Four AI agents · Full repo rating · Step-by-step fix plan</p>
            <div className="social-proof-tags">
              <span>Code review</span>
              <span>Sonar fixes</span>
              <span>Lint cleanup</span>
              <span>Test generation</span>
              <span>Coverage 100%</span>
            </div>
          </section>

          <section className="review-section" id="review" ref={reviewRef}>
            <div className="review-section-head">
              <h2>Run a review</h2>
              <p>{APP_DESCRIPTION}</p>
            </div>

            {!isAuthenticated ? (
              <div className="auth-gate card">
                <h3>Log in to start reviewing</h3>
                <p>Create a free account or log in to run PR scans, view ratings, and download reports.</p>
                <div className="hero-actions">
                  <button type="button" className="btn btn--dark" onClick={() => openAuth('login')}>
                    Log in
                  </button>
                  <button type="button" className="btn btn--primary" onClick={() => openAuth('signup')}>
                    Sign up free
                  </button>
                </div>
              </div>
            ) : (
              <ReviewForm
                onSubmit={handleSubmit}
                loading={loading}
                error={error}
                onLoadSample={handleTrySample}
              />
            )}
          </section>
        </>
      ) : (
        <main className="main">
          <ReviewReport report={report} onReset={goHome} />
        </main>
      )}

      <footer className="footer">
        <p>{APP_FOOTER}</p>
      </footer>
    </div>
  )
}

export default App
