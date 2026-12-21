import { APP_HERO_SUB, APP_TAGLINE } from '../brand.js'
import Logo3D from './Logo3D.jsx'

export default function Hero({ onStartReview, onTrySample }) {
  return (
    <section className="hero" id="top">
      <div className="hero-content">
        <p className="hero-eyebrow">{APP_TAGLINE}</p>
        <h2 className="hero-title">
          Review code.
          <br />
          Fix issues.
          <br />
          Ship with confidence.
        </h2>
        <p className="hero-sub">{APP_HERO_SUB}</p>
        <div className="hero-actions">
          <button type="button" className="btn btn--dark" onClick={onStartReview}>
            Start review
          </button>
          <button type="button" className="btn btn--primary" onClick={onTrySample}>
            Try sample data
          </button>
        </div>
      </div>
      <div className="hero-visual">
        <Logo3D size="hero" variant="light" />
      </div>
    </section>
  )
}
