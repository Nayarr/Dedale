/**
 * Boussole des cartes, comme Google Maps : n'apparaît que si la carte a été tournée ; l'aiguille montre
 * l'orientation de départ ; un appui y revient.
 */
export function MapCompass({ offset, onReset }: { offset: number; onReset: () => void }) {
  if (Math.abs(offset) < 0.02) return null
  const deg = (offset * 180) / Math.PI
  return (
    <button className="map-compass" onClick={onReset} aria-label="Remettre la carte dans son sens de départ" title="Remettre dans le sens de départ">
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden style={{ transform: `rotate(${deg}deg)` }}>
        <path d="M13 2 17.5 13h-9z" fill="var(--color-error-text)" />
        <path d="M13 24 8.5 13h9z" fill="var(--color-border-strong)" />
        <circle cx="13" cy="13" r="2" fill="var(--color-bg-surface)" />
      </svg>
    </button>
  )
}
