export default function Logo3D({ size = 'hero', variant = 'light' }) {
  return (
    <div
      className={`logo-3d logo-3d--${size} logo-3d--${variant}`}
      aria-hidden="true"
    >
      <div className="logo-3d-scene">
        {/* Geometric diamond / prism — Greptile-inspired mark in 3D */}
        <div className="logo-3d-prism">
          <div className="logo-3d-prism-face logo-3d-prism-face--front" />
          <div className="logo-3d-prism-face logo-3d-prism-face--back" />
          <div className="logo-3d-prism-face logo-3d-prism-face--left" />
          <div className="logo-3d-prism-face logo-3d-prism-face--right" />
          <div className="logo-3d-prism-face logo-3d-prism-face--top" />
          <div className="logo-3d-prism-core">
            <span className="logo-3d-mark">DS</span>
          </div>
        </div>
        <div className="logo-3d-orbit logo-3d-orbit--1" />
        <div className="logo-3d-orbit logo-3d-orbit--2" />
        <div className="logo-3d-shine" />
      </div>
    </div>
  )
}
