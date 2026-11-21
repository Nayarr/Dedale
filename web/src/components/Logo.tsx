/**
 * Logo Dédale : le labyrinthe crétois, un anneau par bâtiment (Info, R&T, Chimie),
 * la salle en citron vert au centre et le carré orange à l'écart comme la GEA.
 */
export function Logo({ size = 40, tile = true }: { size?: number; tile?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="Dédale" style={{ flex: 'none', display: 'block' }}>
      {tile && <rect width="48" height="48" rx="12" fill="var(--color-bg-ink)" />}
      <g transform="translate(5.5 5.5) scale(0.72)" fill="none" strokeLinecap="round" strokeWidth="3.6">
        <path d="M30.16 7.09A18 18 0 1 1 17.84 7.09" stroke="var(--color-building-info)" />
        <path d="M19.9 35.28A12 12 0 1 1 28.1 35.28" stroke="var(--color-building-rt)" />
        <path d="M27 18.8A6 6 0 1 1 21 18.8" stroke="var(--color-building-chimie)" />
        <circle cx="24" cy="24" r="2.8" fill="var(--color-accent-lime)" />
      </g>
      <rect x="36" y="35" width="6" height="6" rx="1" transform="rotate(-14 39 38)" fill="var(--color-building-gea)" />
    </svg>
  )
}
