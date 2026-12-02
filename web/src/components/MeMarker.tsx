import { project, type MapCam } from '../lib/mapCamera'

/**
 * Direction à l'écran (radians, comme atan2) d'un cap donné en degrés (0 = nord), au point (x, y) du plan.
 * Le plan est orienté nord en haut : le nord est vers -y. Marche aussi pour la 3D écrasée (sq < 1).
 */
export function screenHeading(cam: MapCam, sq: number, x: number, y: number, headingDeg: number): number {
  const h = (headingDeg * Math.PI) / 180
  const [x0, y0] = project(cam, sq, x, y)
  const [x1, y1] = project(cam, sq, x + Math.sin(h) * 100, y - Math.cos(h) * 100)
  return Math.atan2(y1 - y0, x1 - x0)
}

const R = 54
const SPREAD = (32 * Math.PI) / 180
const CONE = `M0 0 L${R * Math.cos(-SPREAD)} ${R * Math.sin(-SPREAD)} A${R} ${R} 0 0 1 ${R * Math.cos(SPREAD)} ${R * Math.sin(SPREAD)} Z`

/** Ma position (point bleu) et, si le téléphone a une boussole, le cône de la direction où il pointe. */
export function MeMarker({ x, y, angle }: { x: number; y: number; angle: number | null }) {
  return (
    <g className="me-marker" transform={`translate(${x} ${y})`} aria-label="Ma position" role="img">
      <defs>
        <radialGradient id="me-cone-grad" cx="0" cy="0" r={R} gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: 'var(--color-building-info)', stopOpacity: 0.55 }} />
          <stop offset="1" style={{ stopColor: 'var(--color-building-info)', stopOpacity: 0 }} />
        </radialGradient>
      </defs>
      {angle != null && <path className="me-cone" d={CONE} fill="url(#me-cone-grad)" transform={`rotate(${(angle * 180) / Math.PI})`} />}
      <circle className="me-pulse" r={10} />
      <circle className="me-ring" r={10} />
      <circle className="me-dot" r={7} />
    </g>
  )
}

/** Cercle de précision du GPS, dessiné dans le repère du plan (il s'écrase avec la 3D). */
export function MeAccuracy({ x, y, r }: { x: number; y: number; r: number }) {
  return <circle className="me-acc" cx={x} cy={y} r={r} />
}
