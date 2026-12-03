import { PLAN_RAW, type RawWall } from './plan-data'

export type PlanFloorId = 0 | 1 | 2
export const PLAN_FLOORS: PlanFloorId[] = [0, 1, 2]
export type Box = [number, number, number, number]

/** Un local du plan. roomId = salle suivie par l'appli (null : bureau, sanitaires, salle inconnue…). */
export interface PlanRoom {
  key: string
  d: string
  b: Box
  /** textes du plan à afficher (position d'origine) */
  labels: { t: string; c: [number, number] }[]
  roomId: string | null
  /** sanitaires, cages d'escalier, locaux techniques : gris, non cliquables */
  tech: boolean
  /** nom lisible si ce n'est pas une salle suivie (« Bureau », « Loge »…) */
  name: string | null
}

export interface FloorPlan {
  floor: PlanFloorId
  rooms: PlanRoom[]
  circ: { d: string }[]
  walls: RawWall[]
  stairs: Box[]
  lifts: Box[]
  youAreHere: Box | null
  /** textes hors locaux (ex. « Toiture RDC ») */
  notes: { t: string; c: [number, number] }[]
}

/** Numéro écrit sur le plan -> salle de la base, par étage. */
const IDS: Record<PlanFloorId, Record<string, string>> = {
  0: {
    '01': 'RT-001',
    '02': 'INFO-002',
    '06': 'RT-006',
    '06 bis': 'RT-006BIS',
    '07': 'RT-007',
    '012': 'RT-012',
    '013': 'INFO-013',
    'Amphi RT': 'AMPHI-RT',
  },
  1: {
    '102': 'RT-102',
    '105': 'RT-105',
    '106': 'RT-106',
    '107': 'RT-107',
    '108': 'RT-108',
    '109': 'RT-109',
    '110': 'RT-110',
    '111': 'RT-111',
    '112': 'INFO-112',
    '115': 'RT-115',
    '116': 'RT-116',
  },
  2: {},
}

/**
 * Au RDC, les quatre salles le long de l'aile droite portent toutes « 019 » sur le plan :
 * de gauche à droite ce sont la 019, la 018, la 017 et la 016 (relevé à vérifier sur place).
 */
const INFO_ROW_RDC = ['INFO-019', 'INFO-018', 'INFO-017', 'INFO-016']

/** Parties d'une salle à cloison mobile dessinées dans un même local : on vise la salle entière. */
const COMBINED: Record<string, string> = { 'RT-006+RT-006BIS': 'RT-006-006BIS' }

const inside = (b: Box, [x, y]: [number, number]) => x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3]
const area = (b: Box) => b[2] * b[3]

function build(floor: PlanFloorId): FloorPlan {
  const raw = PLAN_RAW[floor]
  const texts = raw.texts.map((t) => ({ ...t, used: false }))
  const rooms: PlanRoom[] = raw.rooms.map((r, i) => ({
    key: `${floor}-${i}`,
    d: r.d,
    b: r.b,
    labels: [],
    roomId: null,
    tech: r.f === 'fond/surface-2',
    name: null,
  }))
  // chaque texte va au plus petit local qui le contient
  for (const t of texts) {
    const owner = rooms.filter((r) => inside(r.b, t.c)).sort((a, b) => area(a.b) - area(b.b))[0]
    if (!owner) continue
    t.used = true
    owner.labels.push({ t: t.t.replace(/\s*\n\s*/g, ' ').trim(), c: t.c })
  }
  let row = 0
  for (const r of rooms.slice().sort((a, b) => a.b[0] - b.b[0])) {
    const ids = r.labels.map((l) => (floor === 0 && l.t === '019' ? INFO_ROW_RDC[row++] : IDS[floor][l.t])).filter(Boolean) as string[]
    if (ids.length === 1) r.roomId = ids[0]
    else if (ids.length > 1) r.roomId = COMBINED[ids.slice().sort().join('+')] ?? ids[0]
    if (!r.roomId) {
      const txt = r.labels.map((l) => l.t).filter((t) => t !== '?' && t !== 'ASC')
      r.name = txt.length ? txt.join(' · ') : null
    }
  }
  const box = (t: string) => raw.syms.filter((s) => s.t === t).map((s) => s.b)
  return {
    floor,
    rooms,
    circ: raw.circ.map((c) => ({ d: c.d })),
    walls: raw.walls,
    stairs: box('Plan/Escalier'),
    lifts: box('Plan/Ascenseur'),
    youAreHere: box('Plan/Vous êtes ici')[0] ?? null,
    notes: texts.filter((t) => !t.used).map((t) => ({ t: t.t, c: t.c })),
  }
}

export const FLOOR_PLANS: Record<PlanFloorId, FloorPlan> = { 0: build(0), 1: build(1), 2: build(2) }

/**
 * Enveloppe du bâtiment à chaque étage (axe des murs extérieurs) : sert de dalle et de contour.
 * RDC reconstruit depuis les murs extérieurs du plan (ailes, tours, hall, avant-corps de l'amphi, pignon).
 */
export const ENVELOPES: Record<PlanFloorId, [number, number][]> = {
  0: [[50, 470], [180, 470], [180, 210], [346, 210], [346, 470], [890, 470], [890, 194], [1070, 194], [1070, 370], [1230, 370], [1230, 160], [1440, 160], [1440, 370], [1614, 370], [1614, 190], [1794, 190], [1794, 440], [2320, 440], [2320, 160], [2490, 160], [2490, 450], [2606, 450], [2606, 640], [2490, 640], [2490, 660], [1794, 660], [1794, 706], [1614, 706], [1614, 680.5], [1070, 680.5], [1070, 710], [890, 710], [890, 706], [227, 706], [227, 773], [180, 773], [180, 706], [50, 706]],
  1: [[50, 420], [180, 420], [180, 100], [346, 100], [346, 420], [890, 420], [890, 100], [1070, 100], [1070, 420], [1614, 420], [1614, 100], [1793, 100], [1793, 420], [2320, 420], [2320, 100], [2490, 100], [2490, 380], [2606, 380], [2606, 620], [2490, 620], [2490, 646], [2320, 646], [2320, 630], [1793, 630], [1793, 646], [1614, 646], [1614, 630], [1070, 630], [1070, 646], [890, 646], [890, 630], [346, 630], [346, 646], [180, 646], [180, 630], [50, 630]],
  2: [[890, 100], [1070, 100], [1070, 396], [1614, 396], [1614, 100], [1793, 100], [1793, 620], [1614, 620], [1614, 604], [1070, 604], [1070, 620], [890, 620]],
}
/** Entrées du bâtiment (ouvertures dans les murs extérieurs), par étage : de x1 à x2 sur le mur horizontal y. */
export const ENTRANCES: Record<PlanFloorId, { x1: number; x2: number; y: number }[]> = {
  0: [
    { x1: 1189, x2: 1241, y: 680.5 },
    { x1: 1439.5, x2: 1489, y: 680.5 },
  ],
  1: [],
  2: [],
}
export const envelopePath = (f: PlanFloorId) => 'M' + ENVELOPES[f].map((p) => p.join(' ')).join(' L') + ' Z'

/** Nom court d'un local non suivi (« San. » -> « WC »…) ; null s'il ne faut rien écrire. */
export function roomName(name: string | null): string | null {
  if (!name) return null
  if (/^San\.$/.test(name)) return 'WC'
  if (/^San\. prof$/.test(name)) return 'WC profs'
  if (/^015 Bureau/.test(name)) return 'Bureau 015'
  // locaux inaccessibles : rien d'écrit (la salle « Réunion » côté R&T en fait partie)
  if (/^(Inaccessible|Réunion)$/.test(name)) return null
  if (/^Secr[ée]tariat Info/.test(name)) return 'Secrétariat Informatique'
  if (/^Secr[ée]tariat RT/.test(name)) return 'Secrétariat R&T'
  if (/^Bureau prof Info/.test(name)) return 'Bureau Dept. Informatique'
  if (/^Bureau prof RT/.test(name)) return 'Bureau Dept. R&T'
  return name
}
/** Type d'un local non suivi qui a sa propre couleur sur la carte. */
export type RoomKind = 'wc' | 'secretariat'
export function roomKind(name: string | null): RoomKind | null {
  if (!name) return null
  if (/^San\./.test(name)) return 'wc'
  if (/^Secr[ée]tariat/.test(name)) return 'secretariat'
  return null
}
/** Étage du plan où se trouve une salle (null si elle n'est pas sur les plans). */
export function planFloorOf(roomId: string): PlanFloorId | null {
  for (const f of PLAN_FLOORS) if (FLOOR_PLANS[f].rooms.some((r) => r.roomId === roomId)) return f
  return null
}

/** Salle à afficher pour un identifiant (la 006 et la 006 bis renvoient à la salle entière). */
export function planTarget(roomId: string): string {
  return roomId === 'RT-006' || roomId === 'RT-006BIS' ? 'RT-006-006BIS' : roomId
}

/** « INFO-016 » -> « 016 », « RT-006BIS » -> « 006 bis », « RT-006-006BIS » -> « 006 / 006 bis ». */
export function shortCode(roomId: string, label?: string | null): string {
  if (label) return label
  return roomId
    .replace(/^(INFO|RT)-/, '')
    .replace(/-/g, ' / ')
    .replace(/BIS/g, ' bis')
}

// ---------------------------------------------------------------------------
// Plan du site : le bâtiment Info / R&T (vrais plans) et les bâtiments sans plan.
// ---------------------------------------------------------------------------

/** Emprise du bâtiment Info / R&T dans le repère du plan. */
export const INFO_RT_BOX: Box = [50, 94, 2556, 680]
export const INFO_RT_CENTER: [number, number] = [INFO_RT_BOX[0] + INFO_RT_BOX[2] / 2, INFO_RT_BOX[1] + INFO_RT_BOX[3] / 2]

/*
 * Abords, relevés sur la vue satellite (Google Maps) puis ramenés au repère du plan :
 *  - vue proche (cour, Chimie, rue) : la façade du bâtiment fait 630 px pour 2556 unités.
 * GEA vient d'OpenStreetMap (voir GEA_PTS).
 */
type Pt = [number, number]
const near = ([x, y]: Pt): Pt => [Math.round(50 + (x - 75) * 4.06), Math.round(706 + (y - 210) * 4.06)]
const poly = (pts: Pt[]) => 'M' + pts.map((p) => p.join(' ')).join(' L') + ' Z'
const line = (pts: Pt[]) => 'M' + pts.map((p) => p.join(' ')).join(' L')
/**
 * Bande de largeur `width` le long d'une ligne brisée, en forme pleine (polygone) : une route ou un bâtiment
 * en longueur. Une forme pleine reste nette sous la déformation isométrique, contrairement à un trait épais.
 */
const band = (pts: Pt[], width: number) => {
  const h = width / 2
  const left: Pt[] = []
  const right: Pt[] = []
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)]
    const b = pts[Math.min(pts.length - 1, i + 1)]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const l = Math.hypot(dx, dy) || 1
    const nx = -dy / l
    const ny = dx / l
    left.push([Math.round(p[0] + nx * h), Math.round(p[1] + ny * h)])
    right.push([Math.round(p[0] - nx * h), Math.round(p[1] - ny * h)])
  })
  return poly([...left, ...right.reverse()])
}
const rect = (a: Pt, b: Pt) => poly([a, [b[0], a[1]], b, [a[0], b[1]]])

export interface Placeholder {
  id: 'CHIMIE' | 'GEA'
  label: string
  /** contour (polygone) */
  d: string
  /** points du contour ou du tracé, pour la 3D */
  pts: Pt[]
  /** où écrire le nom */
  at: Pt
}

const CHIMIE_PTS: Pt[] = [[208, 410], [500, 410], [500, 560], [410, 560], [410, 700], [320, 760], [215, 700], [215, 560], [208, 560]].map((p) => near(p as Pt))
/**
 * Bâtiment GEA : contour du bâtiment OpenStreetMap « Pavillon B » (way 139560266, docs/plans/vitry-osm-raw.json)
 * passé dans le repère du plan avec geoToPlan, puis réduit à la partie GEA (le pavillon d'angle à l'ouest, l'aile
 * le long de l'allée et ses quatre ailes vers le sud) ; le reste du pavillon n'est pas à l'IUT.
 * Position réelle, comme le reste du plan : elle sert à la localisation et servira aux itinéraires.
 */
const GEA_PTS: Pt[] = [
  [-7374, 2622], [-7403, 2684], [-7342, 2711], [-7546, 3205], [-7519, 3217], [-7534, 3251], [-7484, 3350],
  [-7398, 3389], [-7304, 3354], [-7286, 3313], [-7256, 3327], [-7044, 2838], [-6985, 2865], [-6955, 2799],
  [-6714, 2904], [-6750, 2987], [-6715, 3003], [-6947, 3559], [-6774, 3628], [-6532, 3081], [-6402, 3141],
  [-6407, 3150], [-6393, 3182], [-6334, 3210], [-6307, 3198], [-6301, 3182], [-6164, 3242], [-6399, 3798],
  [-6220, 3867], [-5978, 3318], [-5840, 3380], [-5847, 3394], [-5837, 3421], [-5778, 3446], [-5747, 3419],
  [-5604, 3481], [-5839, 4041], [-5792, 4062], [-5788, 4053], [-5662, 4108], [-5420, 3559], [-5285, 3619],
  [-5294, 3637], [-5283, 3660], [-5214, 3690], [-5188, 3660], [-5049, 3720], [-5282, 4278], [-5235, 4299],
  [-5232, 4292], [-5106, 4347], [-4864, 3798], [-4792, 3830], [-4715, 3678], [-5359, 3400], [-5320, 3313],
  [-5271, 3334], [-5196, 3164], [-5246, 3143], [-5240, 3129], [-5426, 3051], [-5432, 3065], [-5477, 3044],
  [-5553, 3217], [-5501, 3240], [-5539, 3325], [-6923, 2723], [-6891, 2647], [-6865, 2659], [-6768, 2440],
  [-7239, 2236], [-7336, 2456], [-7307, 2470], [-7339, 2541], [-7390, 2519], [-7429, 2597]
]

/** Bâtiments dont les plans ne sont pas encore relevés. */
export const PLACEHOLDERS: Placeholder[] = [
  { id: 'CHIMIE', label: 'Chimie', d: poly(CHIMIE_PTS), pts: CHIMIE_PTS, at: near([355, 485]) },
  { id: 'GEA', label: 'GEA', d: poly(GEA_PTS), pts: GEA_PTS, at: [-6150, 3150] },
]

/** Octogone régulier (sommets à 22,5° + k·45°) de rayon `r`, en pixels de la vue satellite. */
const octagon = (c: Pt, r: number) =>
  poly(
    Array.from({ length: 8 }, (_, k) => {
      const t = ((22.5 + 45 * k) * Math.PI) / 180
      return near([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)])
    }),
  )
const FOUNTAIN_C: Pt = [397, 323]
const SHELTER: [Pt, Pt] = [near([456, 280]), near([476, 304])]

/** Fontaine de la cour : place carrée, coins verts, allées en brique, bassin octogonal. */
export const FOUNTAIN = {
  corners: [
    rect(near([345, 271]), near([381, 302])),
    rect(near([413, 271]), near([449, 302])),
    rect(near([345, 344]), near([381, 375])),
    rect(near([413, 344]), near([449, 375])),
  ],
  bricks: [
    rect(near([384, 268]), near([410, 294])),
    rect(near([384, 352]), near([410, 378])),
    rect(near([342, 310]), near([366, 336])),
    rect(near([428, 310]), near([452, 336])),
  ],
  ring: octagon(FOUNTAIN_C, 42),
  basin: octagon(FOUNTAIN_C, 29),
  /** reflet clair, centré dans le bassin */
  glint: octagon(FOUNTAIN_C, 11),
}
/** Abri à vélos et trottinettes, en haut à droite de la fontaine. */
export const BIKE_SHELTER = {
  d: rect(SHELTER[0], SHELTER[1]),
  center: [(SHELTER[0][0] + SHELTER[1][0]) / 2, (SHELTER[0][1] + SHELTER[1][1]) / 2] as Pt,
  size: Math.min(SHELTER[1][0] - SHELTER[0][0], SHELTER[1][1] - SHELTER[0][1]),
}

/** Cour d'honneur : dallage, haies, place centrale. */
export const COURTYARD = {
  paving: rect(near([160, 225]), near([645, 420])),
  hedges: [
    rect(near([158, 232]), near([350, 282])),
    rect(near([435, 222]), near([632, 274])),
    rect(near([163, 372]), near([350, 425])),
    rect(near([440, 362]), near([638, 412])),
  ],
  plaza: rect(near([342, 268]), near([452, 378])),
}
/** Bâtiment voisin sans rapport avec l'appli (à gauche de la cour). */
export const OTHER_BUILDINGS = [rect(near([85, 258]), near([155, 405]))]
/** Rue Paul Armangot, en diagonale au sud-est du site. */
export const STREET = {
  d: line([near([300, 840]), near([920, 235])]),
  /** la rue en forme pleine (180 unités de large) */
  area: band([near([300, 840]), near([920, 235])], 180),
  width: 180,
  label: 'Rue Paul Armangot',
  labelAt: near([700, 480]) as Pt,
  angle: (Math.atan2(235 - 840, 920 - 300) * 180) / Math.PI,
}
/** Cadre de la vue d'ensemble (tout le site, GEA compris). */
export const SITE_VIEW: Box = [-8700, -400, 12600, 4700]
/** Cadre du campus principal (bâtiment Info / R&T, cour, Chimie). */
export const CAMPUS_VIEW: Box = [-300, -100, 3700, 3200]
