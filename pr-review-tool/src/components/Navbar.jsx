import { APP_NAME, NAV_LINKS } from '../brand.js'
import Logo3D from './Logo3D.jsx'

export default function Navbar({
  onGoHome,
  onLogin,
  onSignup,
  onLogout,
  onStartReview,
  user,
  compact,
}) {
  return (
    <nav className={`navbar ${compact ? 'navbar--compact' : ''}`}>
      <button type="button" className="navbar-brand" onClick={onGoHome} aria-label={`${APP_NAME} home`}>
        <Logo3D size="sm" variant="light" />
        <span>{APP_NAME}</span>
      </button>

      {!compact ? (
        <ul className="navbar-links">
          {NAV_LINKS.map((link) => (
            <li key={link.href}>
              <a href={link.href} onClick={(e) => { e.preventDefault(); onGoHome?.() }}>
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="navbar-actions">
        {user ? (
          <>
            <span className="navbar-user">Hi, {user.name.split(' ')[0]}</span>
            <button type="button" className="btn btn--ghost" onClick={onLogout}>
              Log out
            </button>
            {onStartReview ? (
              <button type="button" className="btn btn--primary" onClick={onStartReview}>
                Start review
              </button>
            ) : null}
          </>
        ) : (
          <>
            <button type="button" className="btn btn--ghost" onClick={onLogin}>
              Log in
            </button>
            <button type="button" className="btn btn--primary" onClick={onSignup}>
              Sign up
            </button>
          </>
        )}
      </div>
    </nav>
  )
}
