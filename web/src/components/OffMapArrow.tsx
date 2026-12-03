import { ArrowUp } from 'lucide-react'

/** Marges de l'écran que la flèche évite (barre de recherche en haut, barre d'onglets et fiche en bas). */
export interface ArrowInsets {
  top: number
  right: number
  bottom: number
  left: number
}

/** zone de la carte où poser les flèches (sans passer sous la recherche, les boutons, la légende ni les onglets) */
export const arrowInsets = (desktop: boolean): ArrowInsets =>
  desktop ? { top: 110, right: 100, bottom: 80, left: 60 } : { top: 190, right: 90, bottom: 200, left: 56 }

/**
 * Point (x, y) de l'écran hors de la carte affichée -> où poser la flèche : au bord de la zone libre, sur la
 * droite qui va du centre de la zone vers le point. null si le point est déjà visible.
 */
export function arrowSpot(x: number, y: number, w: number, h: number, m: ArrowInsets): { left: number; top: number; angle: number } | null {
  const x0 = m.left
  const x1 = w - m.right
  const y0 = m.top
  const y1 = h - m.bottom
  if (x1 <= x0 || y1 <= y0) return null
  if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return null
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const dx = x - cx
  const dy = y - cy
  // plus petit facteur qui amène le rayon sur un bord de la zone
  const k = Math.min(dx ? (dx > 0 ? x1 - cx : x0 - cx) / dx : Infinity, dy ? (dy > 0 ? y1 - cy : y0 - cy) / dy : Infinity)
  return { left: cx + dx * k, top: cy + dy * k, angle: (Math.atan2(dy, dx) * 180) / Math.PI + 90 }
}

/** Flèche au bord de la carte qui pointe toujours vers un bâtiment hors de l'écran ; la toucher y emmène. */
export function OffMapArrow({ spot, label, cls, onClick }: { spot: { left: number; top: number; angle: number }; label: string; cls: string; onClick: () => void }) {
  return (
    <button className={`off-arrow ${cls}`} style={{ left: spot.left, top: spot.top }} onClick={onClick} aria-label={`Aller au bâtiment ${label}`}>
      <span className="off-arrow-head" style={{ transform: `rotate(${spot.angle}deg)` }} aria-hidden>
        <ArrowUp size={16} strokeWidth={2.75} />
      </span>
      {label}
    </button>
  )
}
