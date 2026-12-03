import { PLACEHOLDERS, envelopePath, ENVELOPES } from '../lib/plan'
import { SiteArt } from './PlanArt'

/*
 * Aperçu 3D du site pour le widget Carte de l'accueil : la vue d'ensemble de la carte 3D (même rotation,
 * même écrasement, volumes en piles de formes), figée et sans interaction. Les bâtiments ne servent qu'à
 * illustrer : on passe par « Ouvrir la carte ».
 * GEA est ajouté à gauche du bâtiment Info / R&T pour l'illustration seulement : sur la vraie carte il est
 * beaucoup plus à l'ouest.
 */

const A0 = (25 * Math.PI) / 180
const SQ = 0.55
const A = Math.cos(A0)
const C = -Math.sin(A0)
const B = SQ * Math.sin(A0)
const D = SQ * Math.cos(A0)

const W = 348
const H = 236
/** bande du haut laissée libre pour l'étiquette « Carte du site · 3D » posée sur la carte */
const TOP = 40
const H_INFO = 34
const H_CHIMIE = 16
const H_GEA = 26

type Pt = [number, number]
/** GEA en illustration : une barre et trois ailes vers le nord (unités du plan) */
const GEA_X = -2150
const GEA_Y = 330
const GEA_SHAPE: Pt[] = (
  [
    [0, 280], [160, 280], [160, 0], [330, 0], [330, 280], [600, 280], [600, 0], [770, 0], [770, 280], [1040, 280], [1040, 0],
    [1210, 0], [1210, 280], [1320, 280], [1320, 484], [0, 484],
  ] as Pt[]
).map(([x, y]) => [x + GEA_X, y + GEA_Y])
const GEA_D = 'M' + GEA_SHAPE.map((p) => p.join(' ')).join(' L') + ' Z'

const chimie = PLACEHOLDERS.find((p) => p.id === 'CHIMIE')!

// cadrage : tout le dessin (bâtiments, cour, Chimie, GEA) tient dans le cadre avec une marge
const pts: Pt[] = [...ENVELOPES[0], ...chimie.pts, ...GEA_SHAPE]
const xs = pts.map(([x, y]) => A * x + C * y)
const ys = pts.map(([x, y]) => B * x + D * y)
const PAD = 14
const s = Math.min((W - 2 * PAD) / (Math.max(...xs) - Math.min(...xs)), (H - TOP - 2 * PAD - H_INFO) / (Math.max(...ys) - Math.min(...ys)))
const tx = (W - s * (Math.max(...xs) + Math.min(...xs))) / 2
const ty = TOP + (H - TOP + H_INFO - s * (Math.max(...ys) + Math.min(...ys))) / 2
const M = `matrix(${A * s} ${B * s} ${C * s} ${D * s} ${tx} ${ty})`

/** volume : la forme empilée tous les 2 px, puis le toit */
function Volume({ d, h, side, roof, lines = [] }: { d: string; h: number; side: string; roof: string; lines?: number[] }) {
  return (
    <g>
      {Array.from({ length: Math.ceil(h / 2) }, (_, i) => (
        <g key={i} transform={`translate(0 ${-2 * i})`}>
          <path d={d} transform={M} className={side} />
        </g>
      ))}
      {lines.map((dy) => (
        <g key={dy} transform={`translate(0 ${-h + dy})`}>
          <path d={d} transform={M} className="iso-floorline" />
        </g>
      ))}
      <g transform={`translate(0 ${-h})`}>
        <path d={d} transform={M} className={roof} />
      </g>
    </g>
  )
}

export function SiteMini() {
  return (
    <svg className="site-mini" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Aperçu 3D du site : bâtiments Info / R&T, Chimie et GEA">
      <g transform={M}>
        <SiteArt chimie={false} bikeIcon={false} />
      </g>
      <Volume d={GEA_D} h={H_GEA} side="iso-side-gea" roof="pa-slab" lines={[H_GEA / 3, (2 * H_GEA) / 3]} />
      <Volume d={chimie.d} h={H_CHIMIE} side="iso-side-chimie" roof="pa-slab" />
      <Volume d={envelopePath(0)} h={H_INFO} side="iso-side" roof="pa-slab" lines={[H_INFO / 3, (2 * H_INFO) / 3]} />
    </svg>
  )
}
