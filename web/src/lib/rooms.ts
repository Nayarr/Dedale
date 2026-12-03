import type { BuildingId, ClassRow, FreeRoom, LivePresence, Report, RoomState, RoomStatus } from './types'
import { MIN, addMin, atParis, dayKey, fmtAgo, fmtTime } from './time'
import { shortModule } from './teachers'

export const BUILDINGS: Record<BuildingId, { short: string; name: string; cls: string }> = {
  INFO: { short: 'Info', name: 'Bâtiment Info', cls: 'b-info' },
  RT: { short: 'R&T', name: 'Bâtiment R&T', cls: 'b-rt' },
  CHIMIE: { short: 'Chimie', name: 'Bâtiment Chimie', cls: 'b-chimie' },
  GEA: { short: 'GEA', name: 'Bâtiment GEA', cls: 'b-gea' },
}
export const BUILDING_ORDER: BuildingId[] = ['INFO', 'RT', 'CHIMIE', 'GEA']

export const floorShort = (f: number | null) => (f == null ? '?' : f === 0 ? 'RDC' : f === 1 ? '1er' : `${f}e`)
export const floorLong = (f: number | null) =>
  f == null ? 'étage inconnu' : f === 0 ? 'rez-de-chaussée' : f === 1 ? '1er étage' : `${f}e étage`

/** « Bât. Info · RDC » */
export const placeShort = (b: BuildingId, f: number | null) => `Bât. ${BUILDINGS[b].short}${f == null ? '' : ` · ${floorShort(f)}`}`

export const STATE_LABEL: Record<RoomState, string> = {
  free: 'Libre',
  shared: 'Partagée',
  dnd: 'Ne pas déranger',
  occupied: 'Occupée',
  class: 'En cours',
}

/** Pause entre deux cours (en minutes) qui ne compte pas comme un créneau libre (comme class_break_max_min en base). */
export const BREAK_MIN = 15

/** Heures d'ouverture de l'IUT (comme iut_opening / iut_closing en base) : on ne réserve qu'entre les deux. */
export const OPENING = '08:00'
export const CLOSING = '19:30'

/** Heures prises en compte pour le planning d'une salle. */
export const DAY_START = OPENING
export const DAY_END = CLOSING

export interface RowView {
  roomId: string
  building: BuildingId
  floor: number | null
  state: RoomState
  pill: string
  detail: string
}

/** Ligne de la liste à partir de l'état en direct d'une salle. */
export function rowFromStatus(s: RoomStatus, live: LivePresence[], reports: Report[], now: Date): RowView {
  const base = { roomId: s.room_id, building: s.building_id, floor: s.floor, state: s.status }
  switch (s.status) {
    case 'free':
      return { ...base, pill: 'Libre', detail: s.free_until ? `jusqu'à ${fmtTime(s.free_until)}` : 'toute la journée' }
    case 'shared': {
      const open = live.filter((p) => p.room_id === s.room_id && p.mode === 'open' && new Date(p.starts_at) <= now)
      const end = open.reduce<string | null>((m, p) => (!m || p.effective_end > m ? p.effective_end : m), null)
      return { ...base, pill: `${s.people} pers.`, detail: end ? `ouvert · jusqu'à ${fmtTime(end)}` : 'ouvert' }
    }
    case 'dnd':
      return { ...base, pill: 'Ne pas déranger', detail: `groupe de ${s.people} · ${s.dnd_until ? fmtTime(s.dnd_until) : ''}` }
    case 'occupied': {
      const r = reports.filter((x) => x.room_id === s.room_id && x.kind === 'occupied').sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
      return { ...base, pill: 'Occupée', detail: r ? `signalée ${fmtAgo(r.created_at, now)}` : 'signalée' }
    }
    case 'class':
      return { ...base, pill: 'En cours', detail: `${s.class_module ?? 'Cours'} · ${s.class_ends_at ? fmtTime(s.class_ends_at) : ''}` }
  }
}

/** Ligne de la liste pour un créneau futur (résultat de free_rooms). */
export function rowFromFree(f: FreeRoom): RowView {
  const base = { roomId: f.room_id, building: f.building_id, floor: f.floor }
  if (f.people > 0) return { ...base, state: 'shared', pill: `${f.people} pers.`, detail: 'groupe ouvert prévu' }
  return { ...base, state: 'free', pill: 'Libre', detail: f.free_until ? `jusqu'à ${fmtTime(f.free_until)}` : 'toute la journée' }
}

const ORDER: Record<RoomState, number> = { free: 0, shared: 1, occupied: 2, dnd: 3, class: 4 }
export function sortRows(rows: RowView[]): RowView[] {
  return [...rows].sort(
    (a, b) => ORDER[a.state] - ORDER[b.state] || BUILDING_ORDER.indexOf(a.building) - BUILDING_ORDER.indexOf(b.building) || a.roomId.localeCompare(b.roomId),
  )
}

// ---------------------------------------------------------------------------
// Planning du jour d'une salle
// ---------------------------------------------------------------------------
export type SegmentKind = 'class' | 'free' | 'open' | 'dnd'
export interface Segment {
  kind: SegmentKind
  start: Date
  end: Date
  label: string
  now: boolean
}

interface Busy {
  kind: Exclude<SegmentKind, 'free'>
  start: Date
  end: Date
  label: string
}

/**
 * Découpe la journée d'une salle en créneaux : cours, présences, et trous libres entre les deux.
 * Les présences qui chevauchent un cours sont coupées (le cours reprend toujours la main).
 */
export function buildDayPlan(
  day: string,
  classes: ClassRow[],
  presences: LivePresence[],
  now: Date,
  minFreeMin = 10,
): Segment[] {
  const dayStart = atParis(day, DAY_START)
  // fin de journée : la fermeture, repoussée (jusqu'à 22:00) par un cours ou une présence plus tardive
  const lastEnd = Math.max(...classes.map((c) => +new Date(c.ends_at)), ...presences.map((p) => +new Date(p.effective_end)), 0)
  const dayEnd = new Date(Math.min(Math.max(+atParis(day, DAY_END), lastEnd), +atParis(day, '22:00')))
  const busy: Busy[] = []
  for (const c of classes) {
    if (c.cancelled) continue
    busy.push({ kind: 'class', start: new Date(c.starts_at), end: new Date(c.ends_at), label: classLabel(c) })
  }
  const classOnly = busy.slice()
  // présences regroupées par mode et créneau
  const groups = new Map<string, { mode: 'open' | 'dnd'; start: Date; end: Date; people: number; note: string | null }>()
  for (const p of presences) {
    const start = new Date(p.starts_at)
    const end = new Date(p.effective_end)
    const key = `${p.mode}|${start.getTime()}|${end.getTime()}`
    const g = groups.get(key)
    if (g) g.people += p.group_size
    else groups.set(key, { mode: p.mode, start, end, people: p.group_size, note: p.note })
  }
  for (const g of groups.values()) {
    let { start, end } = g
    for (const c of classOnly) {
      if (c.start < end && c.end > start) {
        if (c.start <= start) start = c.end
        else end = c.start
      }
    }
    if (end <= start) continue
    const label =
      g.mode === 'dnd'
        ? `Groupe de ${g.people}${g.note ? ` · ${g.note}` : ' · au calme'}`
        : `Ouvert · ${g.people} ${g.people > 1 ? 'personnes' : 'personne'} sur place`
    busy.push({ kind: g.mode === 'dnd' ? 'dnd' : 'open', start, end, label })
  }
  busy.sort((a, b) => a.start.getTime() - b.start.getTime())

  const out: Segment[] = []
  let cursor = dayStart
  const isNow = (s: Date, e: Date) => now >= s && now < e
  for (const b of busy) {
    const start = b.start < dayStart ? dayStart : b.start
    const end = b.end > dayEnd ? dayEnd : b.end
    if (end <= dayStart || start >= dayEnd) continue
    const gap = start.getTime() - cursor.getTime()
    const prev = out[out.length - 1]
    if (gap > 0 && gap <= BREAK_MIN * MIN && prev?.kind === 'class' && b.kind === 'class') {
      // pause entre deux cours : la salle n'est pas libre pour autant
      out.push({ kind: 'class', start: cursor, end: start, label: 'Pause entre deux cours', now: isNow(cursor, start) })
    } else if (gap >= minFreeMin * MIN) {
      out.push({ kind: 'free', start: cursor, end: start, label: 'Libre', now: isNow(cursor, start) })
    }
    const s = start < cursor ? cursor : start
    if (end > s) out.push({ ...b, start: s, end, now: isNow(s, end) })
    if (end > cursor) cursor = end
  }
  if (dayEnd.getTime() - cursor.getTime() >= minFreeMin * MIN) {
    out.push({ kind: 'free', start: cursor, end: dayEnd, label: 'Libre', now: isNow(cursor, dayEnd) })
  }
  return out
}

export function classLabel(c: Pick<ClassRow, 'module' | 'promo_name'>): string {
  const mod = shortModule(c.module)
  return c.promo_name ? `${mod} · ${c.promo_name}` : mod
}

/** Prochain créneau libre d'au moins `minMin` minutes à partir de `from` (null si aucun avant la fermeture). */
export function nextFreeGap(day: string, classes: ClassRow[], from: Date, minMin = 30): { start: Date; end: Date } | null {
  const dayEnd = atParis(day, DAY_END)
  const busy = classes
    .filter((c) => !c.cancelled)
    .map((c) => ({ start: new Date(c.starts_at), end: new Date(c.ends_at) }))
    .sort((a, b) => a.start.getTime() - b.start.getTime())
  let cursor = from
  for (const b of busy) {
    if (b.end <= cursor) continue
    if (b.start.getTime() - cursor.getTime() >= minMin * MIN) return { start: cursor, end: b.start }
    if (b.end > cursor) cursor = b.end
  }
  if (dayEnd.getTime() - cursor.getTime() >= minMin * MIN) return { start: cursor, end: dayEnd }
  return null
}

// ---------------------------------------------------------------------------
// Choix d'heures (« J'y vais jusqu'à », « Prolonger jusqu'à »)
// ---------------------------------------------------------------------------
/**
 * Heures de fin proposées : toutes les 30 min après `from`, sans dépasser `from + maxMin`
 * ni `limit` (début du prochain cours ou d'un autre groupe). La limite elle-même est proposée
 * quand elle tombe avant le plafond.
 */
export function endOptions(from: Date, maxMin: number, limit: Date | null, count = 4): Date[] {
  const hardMax = addMin(from, maxMin)
  const cap = limit && limit < hardMax ? limit : hardMax
  const out: Date[] = []
  let t = addMin(from, 30)
  t = new Date(Math.ceil(t.getTime() / (30 * MIN)) * 30 * MIN)
  while (t <= cap && out.length < count) {
    out.push(t)
    t = addMin(t, 30)
  }
  // la limite (cours, autre groupe) est proposée telle quelle ; pas le plafond des 2 h
  if (limit && limit < hardMax && cap > from && !out.some((d) => d.getTime() === cap.getTime()) && cap.getTime() - from.getTime() >= 15 * MIN) {
    if (out.length >= count) out[count - 1] = cap
    else out.push(cap)
  }
  return out
}

export const today = (now: Date) => dayKey(now)

/** Initiales pour l'avatar : « Rayan » -> « RA », « marie.k » -> « MK ». */
export function initials(name: string): string {
  const parts = name.trim().split(/[\s._-]+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return name.trim().slice(0, 2).toUpperCase()
}
