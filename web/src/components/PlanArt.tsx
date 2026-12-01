import type { KeyboardEvent, ReactNode } from 'react'
import { BIKE_SHELTER, COURTYARD, ENTRANCES, FOUNTAIN, ENVELOPES, OTHER_BUILDINGS, PLACEHOLDERS, STREET, envelopePath, roomName, shortCode, type FloorPlan, type PlanFloorId, type PlanRoom } from '../lib/plan'
import type { Room, RoomState } from '../lib/types'

/*
 * Dessin des plans dans le style des concepts Figma « Carte – concepts v2 » (C1 à C6) :
 * dalle blanche cernée d'encre avec ombre portée, salles en tuiles arrondies (sans murs intérieurs),
 * numéros en Bricolage Grotesque. Tout est en unités du plan : la 2D l'affiche tel quel, la 3D
 * isométrique le passe dans une matrice. Les épaisseurs de traits restent constantes à l'écran.
 */

export const TILE_INSET = 3.5
export const TILE_RADIUS = 11
/** échelle de référence des concepts (vue d'ensemble 2D sur PC) pour la taille des textes */
const REF = 0.395

export interface RoomLook {
  state: RoomState
}

/** Abords : cour, haies, place, bâtiment voisin, rue ; Chimie à plat (pointillés) si demandé. */
export function SiteArt({ chimie = true, bikeIcon = true, onSoon }: { chimie?: boolean; bikeIcon?: boolean; onSoon?: (label: string) => void }) {
  return (
    <g className="pa-site">
      <path d={COURTYARD.paving} className="pa-paving" />
      {COURTYARD.hedges.map((d, i) => (
        <path key={i} d={d} className="pa-hedge" />
      ))}
      <path d={COURTYARD.plaza} className="pa-plaza" />
      {FOUNTAIN.corners.map((d, i) => (
        <path key={`c${i}`} d={d} className="pa-hedge" />
      ))}
      {FOUNTAIN.bricks.map((d, i) => (
        <path key={`b${i}`} d={d} className="pa-brick" />
      ))}
      <path d={FOUNTAIN.ring} className="pa-fountain-ring" />
      <path d={FOUNTAIN.basin} className="pa-fountain-water" />
      <path d={FOUNTAIN.glint} className="pa-fountain-glint" />
      <path d={BIKE_SHELTER.d} className="pa-shelter" />
      {bikeIcon && <BikeIcon cx={BIKE_SHELTER.center[0]} cy={BIKE_SHELTER.center[1]} size={BIKE_SHELTER.size * 0.7} />}
      {OTHER_BUILDINGS.map((d, i) => (
        <path key={i} d={d} className="pa-neighbor" />
      ))}
      <path d={STREET.area} className="pa-road" />
      {chimie &&
        PLACEHOLDERS.map((p) => (
          <path
            key={p.id}
            d={p.d}
            className={`pa-soon b-${p.id.toLowerCase()}`}
            role={onSoon ? 'button' : undefined}
            tabIndex={onSoon ? 0 : undefined}
            aria-label={`Bâtiment ${p.label} : plan à venir`}
            onClick={() => onSoon?.(p.label)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSoon?.(p.label)}
          />
        ))}
    </g>
  )
}

/** Dalle du bâtiment (enveloppe des murs extérieurs) avec son ombre portée. */
export function Slab({ floor, shadow = true }: { floor: PlanFloorId; shadow?: boolean }) {
  const d = envelopePath(floor)
  return (
    <g className="pa-slab-group">
      {shadow && <path d={d} className="pa-shadow" transform="translate(0 14)" />}
      <path d={d} className="pa-slab" />
    </g>
  )
}

/** Ouvertures des entrées dans le contour de la dalle (hauteur `gap` en unités du plan). */
export function EntranceGaps({ floor, gap }: { floor: PlanFloorId; gap: number }) {
  return (
    <g aria-hidden>
      {ENTRANCES[floor].map((e, k) => (
        <rect key={k} x={e.x1} y={e.y - gap / 2} width={e.x2 - e.x1} height={gap} className="pa-entrance-gap" />
      ))}
    </g>
  )
}

/** Mêmes points que l'enveloppe, pour l'épaisseur en 3D. */
export const envelopeOf = (f: PlanFloorId) => ENVELOPES[f]

const ACCESS_ICON = (
  <g fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
    <circle cx={16} cy={4} r={1} />
    <path d="m18 19 1-7-6 1" />
    <path d="m5 8 3-3 5.5 3-2.36 3.5" />
    <path d="M4.24 14.5a5 5 0 0 0 6.88 6" />
    <path d="M13.76 17.5a5 5 0 0 0-6.88-6" />
  </g>
)

/** Pictogramme d'accessibilité (lucide « accessibility ») dans un carré de `size` centré en (cx, cy). */
export function AccessIcon({ cx, cy, size }: { cx: number; cy: number; size: number }) {
  const k = size / 24
  return (
    <g transform={`translate(${cx - size / 2} ${cy - size / 2}) scale(${k})`} aria-hidden>
      {ACCESS_ICON}
    </g>
  )
}

const BIKE_ICON = (
  <g fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
    <circle cx={18.5} cy={17.5} r={3.5} />
    <circle cx={5.5} cy={17.5} r={3.5} />
    <circle cx={15} cy={5} r={1} />
    <path d="M12 17.5V14l-3-3 4-3 2 3h2" />
  </g>
)

/** Pictogramme vélo (lucide « bike ») dans un carré de `size` centré en (cx, cy) : l'abri à vélos. */
export function BikeIcon({ cx, cy, size }: { cx: number; cy: number; size: number }) {
  const k = size / 24
  return (
    <g transform={`translate(${cx - size / 2} ${cy - size / 2}) scale(${k})`} aria-hidden>
      {BIKE_ICON}
    </g>
  )
}

/** Sommets d'un local dessiné en polygone (« M x y L … Z ») ; null pour un rectangle. */
function polygonOf(d: string): [number, number][] | null {
  if (!/L/.test(d)) return null
  const nums = (d.match(/-?\d*\.?\d+/g) ?? []).map(Number)
  const pts: [number, number][] = []
  for (let k = 0; k + 1 < nums.length; k += 2) pts.push([nums[k], nums[k + 1]])
  const last = pts[pts.length - 1]
  if (pts.length > 1 && last[0] === pts[0][0] && last[1] === pts[0][1]) pts.pop()
  return pts.length > 4 ? pts : null
}

/** Polygone à angles droits rentré de `inset` et aux coins arrondis de rayon `r` (salles en L). */
export function roundedInsetPath(pts: [number, number][], inset: number, r: number): string {
  const n = pts.length
  let area = 0
  for (let k = 0; k < n; k++) {
    const [x1, y1] = pts[k]
    const [x2, y2] = pts[(k + 1) % n]
    area += x1 * y2 - x2 * y1
  }
  const sg = Math.sign(area) || 1
  const unit = (dx: number, dy: number): [number, number] => {
    const l = Math.hypot(dx, dy) || 1
    return [dx / l, dy / l]
  }
  // chaque sommet recule le long des normales intérieures des deux côtés qui s'y rejoignent
  const q = pts.map((v, k) => {
    const p = pts[(k - 1 + n) % n]
    const nx = pts[(k + 1) % n]
    const e1 = unit(v[0] - p[0], v[1] - p[1])
    const e2 = unit(nx[0] - v[0], nx[1] - v[1])
    const n1: [number, number] = [-e1[1] * sg, e1[0] * sg]
    const n2: [number, number] = [-e2[1] * sg, e2[0] * sg]
    return [v[0] + inset * (n1[0] + n2[0]), v[1] + inset * (n1[1] + n2[1])] as [number, number]
  })
  const parts: string[] = []
  q.forEach((v, k) => {
    const p = q[(k - 1 + n) % n]
    const nx = q[(k + 1) % n]
    const l1 = Math.hypot(v[0] - p[0], v[1] - p[1])
    const l2 = Math.hypot(nx[0] - v[0], nx[1] - v[1])
    const rr = Math.min(r, l1 / 2, l2 / 2)
    const e1 = unit(v[0] - p[0], v[1] - p[1])
    const e2 = unit(nx[0] - v[0], nx[1] - v[1])
    const a: [number, number] = [v[0] - e1[0] * rr, v[1] - e1[1] * rr]
    const b: [number, number] = [v[0] + e2[0] * rr, v[1] + e2[1] * rr]
    parts.push(`${k ? 'L' : 'M'}${a[0].toFixed(1)} ${a[1].toFixed(1)} Q${v[0].toFixed(1)} ${v[1].toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)}`)
  })
  return parts.join(' ') + ' Z'
}

/** Forme d'une tuile de salle : vraie forme pour une salle en L, rectangle arrondi sinon. */
export function tileShape(r: PlanRoom, props: Record<string, unknown> = {}) {
  const i = TILE_INSET
  const poly = polygonOf(r.d)
  const [x, y, w, h] = r.b
  return poly ? (
    <path key={r.key} d={roundedInsetPath(poly, i, TILE_RADIUS)} {...props} />
  ) : (
    <rect key={r.key} x={x + i} y={y + i} width={w - 2 * i} height={h - 2 * i} rx={TILE_RADIUS} {...props} />
  )
}

/** Découpe un nom en lignes qui tiennent dans `width` (unités), à la taille `fs`. */
function wrap(text: string, width: number, fs: number): string[] | null {
  const words = text.split(' ')
  const cw = fs * 0.58
  if (Math.max(...words.map((w) => w.length)) * cw > width) return null
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (next.length * cw > width && cur) {
      lines.push(cur)
      cur = w
    } else cur = next
  }
  if (cur) lines.push(cur)
  return lines.length <= 3 ? lines : null
}

interface TilesProps {
  plan: FloorPlan
  looks: Map<string, RoomLook>
  rooms: Map<string, Room>
  selected: string | null
  labels?: boolean
  /** la 3D dessine elle-même les salles suivies, en relief */
  skipTracked?: boolean
  onRoom?: (r: PlanRoom) => void
  dragged?: () => boolean
  /** angle (degrés) qui remet les textes droits quand la carte est tournée */
  textAngle?: number
}

/** Salles en tuiles, escaliers et ascenseurs d'un étage. */
export function FloorTiles({ plan, looks, rooms, selected, labels = true, skipTracked = false, onRoom, dragged, textAngle = 0 }: TilesProps) {
  const upright = (cx: number, cy: number) => (textAngle ? `rotate(${textAngle} ${cx} ${cy})` : undefined)
  const i = TILE_INSET
  const click = (r: PlanRoom) => {
    if (dragged?.()) return
    onRoom?.(r)
  }
  const key = (e: KeyboardEvent, r: PlanRoom) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onRoom?.(r)
    }
  }
  const tiles: ReactNode[] = []
  const texts: ReactNode[] = []
  const shape = tileShape
  for (const r of plan.rooms) {
    const [x, y, w, h] = r.b
    const tw = w - 2 * i
    const th = h - 2 * i
    if (tw <= 0 || th <= 0) continue
    if (r.roomId && skipTracked) continue
    if (r.roomId) {
      const st = looks.get(r.roomId)?.state ?? 'class'
      const isSel = selected === r.roomId
      tiles.push(
        shape(r, {
          className: `pa-room is-tracked s-${st} ${isSel ? 'is-selected' : ''}`,
          role: 'button',
          tabIndex: 0,
          'aria-label': `Salle ${r.roomId}`,
          onClick: () => click(r),
          onKeyDown: (e: KeyboardEvent) => key(e, r),
        }),
      )
      if (labels) {
        const code = shortCode(r.roomId, rooms.get(r.roomId)?.label)
        const fs = Math.max(8 / REF, Math.min(15 / REF, (tw - 6 / REF) / (code.length * 0.62)))
        texts.push(
          <text key={`t${r.key}`} x={x + w / 2} y={y + h / 2} className={`pa-code s-${st}`} style={{ fontSize: fs }} transform={upright(x + w / 2, y + h / 2)}>
            {code}
          </text>,
        )
      }
    } else {
      const name = roomName(r.name)
      tiles.push(
        shape(r, {
          className: `pa-room ${r.tech ? 'is-tech' : 'is-other'}`,
          role: r.tech ? undefined : 'button',
          tabIndex: r.tech ? undefined : 0,
          'aria-label': r.tech ? undefined : (name ?? 'Local'),
          onClick: r.tech ? undefined : () => click(r),
          onKeyDown: r.tech ? undefined : (e: KeyboardEvent) => key(e, r),
        }),
      )
      if (labels && name) {
        // taille normale, sinon un peu plus petit pour que les noms longs tiennent dans leur tuile
        let fs = 9 / REF
        let lines: string[] | null = null
        // « WC profs » se réduit à « WC » quand la tuile est trop petite
        const variants = name.startsWith('WC ') ? [name, 'WC'] : [name]
        search: for (const v of variants)
          for (const k of [1, 0.85, 0.72, 0.6]) {
            const f = (9 / REF) * k
            const l = th > f * 1.6 ? wrap(v, tw - 10, f) : null
            if (l && l.length * f * 1.2 < th) {
              fs = f
              lines = l
              break search
            }
          }
        if (lines)
          texts.push(
            <text key={`t${r.key}`} x={x + w / 2} y={y + h / 2 - ((lines.length - 1) * fs * 1.2) / 2} className="pa-name" style={{ fontSize: fs }} transform={upright(x + w / 2, y + h / 2)}>
              {lines.map((l, j) => (
                <tspan key={j} x={x + w / 2} dy={j ? fs * 1.2 : 0}>
                  {l}
                </tspan>
              ))}
            </text>,
          )
      }
    }
  }
  return (
    <g className="pa-floor">
      {tiles}
      {plan.stairs.map(([x, y, w, h], k) => {
        const n = Math.max(3, Math.round(w / 18))
        const tw = w - 2 * i
        return (
          <g key={`s${k}`} className="pa-stairs" aria-hidden>
            <rect x={x + i} y={y + i} width={tw} height={h - 2 * i} rx={TILE_RADIUS} />
            {Array.from({ length: n - 1 }, (_, j) => (
              <rect key={j} className="pa-step" x={x + i + ((j + 1) * tw) / n} y={y + i + 5} width={3} height={Math.max(1, h - 2 * i - 10)} />
            ))}
          </g>
        )
      })}
      {plan.lifts.map(([x, y, w, h], k) => (
        <g key={`l${k}`} className="pa-lift" aria-label="Ascenseur (accès PMR)">
          <rect x={x + i} y={y + i} width={w - 2 * i} height={h - 2 * i} rx={TILE_RADIUS * 0.6} />
          {labels && <AccessIcon cx={x + w / 2} cy={y + h / 2} size={Math.min(w, h) * 0.7} />}
        </g>
      ))}
      {texts}
    </g>
  )
}

/** Pastille de taille fixe à l'écran (upp = unités du plan par pixel ; 1 en coordonnées écran). */
export function Pill({ x, y, text, cls, upp = 1, size = 12, font = 'body', anchor = 'center' }: { x: number; y: number; text: string; cls: string; upp?: number; size?: number; font?: 'body' | 'display'; anchor?: 'center' | 'left' }) {
  const cw = font === 'display' ? 0.64 : 0.6
  const w = (text.length * size * cw + (font === 'display' ? 18 : 24)) * upp
  const h = (size + 14) * upp
  const left = anchor === 'center' ? x - w / 2 : x
  return (
    <g className={`pa-pill ${cls}`} transform={`translate(${left} ${y - h / 2})`}>
      <rect width={w} height={h} rx={h / 2} />
      <text x={w / 2} y={h / 2} className={font === 'display' ? 'is-display' : undefined} style={{ fontSize: size * upp }}>
        {text}
      </text>
    </g>
  )
}

/** Repère « salle choisie » (épingle noire, point citron, tige), pointe en (x, y). */
export function RoomPin({ x, y, upp = 1, big = false }: { x: number; y: number; upp?: number; big?: boolean }) {
  const r = (big ? 15 : 14) * upp
  const stem = (big ? 22 : 10) * upp
  return (
    <g className="pa-pin" aria-hidden>
      <rect x={x - 1.5 * upp} y={y - stem} width={3 * upp} height={stem} />
      <circle cx={x} cy={y - stem - r + 2 * upp} r={r} />
      <circle cx={x} cy={y - stem - r + 2 * upp} r={(big ? 5.5 : 5) * upp} className="dot" />
    </g>
  )
}
