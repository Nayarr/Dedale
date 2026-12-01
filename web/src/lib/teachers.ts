import type { TeacherClass, TeacherState, TeacherStatus } from './types'
import { MIN, addMin, atParis, dayKey, fmtDay, fmtLongDay, fmtTime } from './time'
import type { Segment } from './rooms'

/** « FI1A-FI1A2-R1.01-Dev » -> « R1.01-Dev » : on retire les codes de groupe Formadep devant la ressource. */
export function shortModule(module: string | null | undefined): string {
  if (!module) return 'Cours'
  const m = module.replace(/\s+/g, ' ').trim()
  const i = m.search(/\b(R\d|SA[EÉ]\s?\d|SAÉ|SAE|P\d\.|TP |TD |CM )/i)
  return i > 0 ? m.slice(i) : m
}

const DEPT_SHORT: Record<string, string> = {
  Informatique: 'Info',
  'Réseaux et Télécommunications': 'R&T',
  Chimie: 'Chimie',
  GEA: 'GEA',
}
export const deptLabel = (d: string[] | null) => (d && d.length ? d.map((x) => DEPT_SHORT[x] ?? x).join(' · ') : null)

export const TEACHER_PILL: Record<TeacherState, { state: 'shared' | 'free' | 'class'; label: string }> = {
  class: { state: 'shared', label: 'En cours' },
  free: { state: 'free', label: 'Pas en cours' },
  off: { state: 'class', label: 'Pas de cours auj.' },
}

/** Jour court relatif : « aujourd'hui », « demain », sinon « lun. 30 nov. ». */
export function relDay(d: string | Date, now: Date): string {
  const k = dayKey(d)
  if (k === dayKey(now)) return "aujourd'hui"
  if (k === dayKey(addMin(now, 24 * 60))) return 'demain'
  return fmtDay(d)
}

export interface TeacherRow {
  name: string
  state: TeacherState
  detail: string
  time: string
}

export function teacherRow(t: TeacherStatus, now: Date): TeacherRow {
  const base = { name: t.name, state: t.status }
  if (t.status === 'class')
    return { ...base, detail: `${shortModule(t.module)} · ${t.room_label ?? 'salle non précisée'}`, time: `jusqu'à ${fmtTime(t.ends_at!)}` }
  if (t.status === 'free')
    return {
      ...base,
      detail: t.last_room_label
        ? `Dernier cours : ${t.last_room_label}`
        : t.next_starts_at
          ? `Prochain : ${fmtTime(t.next_starts_at)} · ${t.next_room_label ?? '?'}`
          : 'Plus de cours aujourd’hui',
      time: t.free_until ? `jusqu'à ${fmtTime(t.free_until)}` : 'fini pour aujourd’hui',
    }
  return {
    ...base,
    detail: t.next_starts_at ? `Prochain : ${relDay(t.next_starts_at, now)} ${fmtTime(t.next_starts_at)}` : 'Aucun cours prévu',
    time: 'aucun cours',
  }
}

/** Planning du jour d'un prof : ses cours et les trous « Pas de cours » entre eux. */
export function teacherDayPlan(classes: TeacherClass[], now: Date, minGapMin = 10): Segment[] {
  const sorted = [...classes].sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const out: Segment[] = []
  const isNow = (s: Date, e: Date) => now >= s && now < e
  let cursor: Date | null = null
  for (const c of sorted) {
    const s = new Date(c.starts_at)
    const e = new Date(c.ends_at)
    if (cursor && s.getTime() - cursor.getTime() >= minGapMin * MIN) {
      out.push({ kind: 'free', start: cursor, end: s, label: 'Pas de cours', now: isNow(cursor, s) })
    }
    const start = cursor && s < cursor ? cursor : s
    if (e > start) out.push({ kind: 'class', start, end: e, label: `${shortModule(c.module)} · ${c.room_label ?? 'salle ?'}`, now: isNow(start, e) })
    if (!cursor || e > cursor) cursor = e
  }
  return out
}

export interface WeekDay {
  day: string
  label: string
  items: string[]
}

/** Semaine du lundi au vendredi : une ligne par jour (« 08:00 – 10:00 · GEA-02 »). */
export function weekSummary(classes: TeacherClass[], monday: string): WeekDay[] {
  const out: WeekDay[] = []
  for (let i = 0; i < 5; i++) {
    const d = dayKey(addMin(atParis(monday, '12:00'), i * 24 * 60))
    const label = fmtDay(atParis(d, '12:00')).replace(/\s\S+$/, '')
    const items = classes
      .filter((c) => dayKey(c.starts_at) === d)
      .map((c) => `${fmtTime(c.starts_at)} – ${fmtTime(c.ends_at)} · ${c.room_label ?? 'salle ?'}`)
    out.push({ day: d, label: label.charAt(0).toUpperCase() + label.slice(1), items })
  }
  return out
}

/** Lundi (« 2026-11-23 ») de la semaine d'une date, à Paris. */
export function mondayOf(d: Date): string {
  const noon = atParis(dayKey(d), '12:00')
  const wd = (noon.getUTCDay() + 6) % 7
  return dayKey(addMin(noon, -wd * 24 * 60))
}

/** Semaine à afficher pour un prof sans cours aujourd'hui : celle de son prochain cours. */
export function displayWeek(t: TeacherStatus, now: Date): string {
  return mondayOf(t.next_starts_at ? new Date(t.next_starts_at) : now)
}

/** Jusqu'où les flèches de la fiche prof remontent / avancent (jours calendaires autour d'aujourd'hui). */
export const DAY_NAV_BACK = 14
export const DAY_NAV_AHEAD = 21

/** Jour ouvré suivant (dir = 1) ou précédent (dir = -1), en sautant le week-end. */
export function stepSchoolDay(day: string, dir: 1 | -1): string {
  let cur = atParis(day, '12:00')
  for (;;) {
    cur = addMin(cur, dir * 24 * 60)
    const wd = cur.getUTCDay()
    if (wd !== 0 && wd !== 6) return dayKey(cur)
  }
}

/** Bornes (incluses) de la navigation par jour : de 2 semaines avant à 3 semaines après aujourd'hui. */
export function dayNavBounds(today: string): { min: string; max: string } {
  const noon = atParis(today, '12:00')
  return { min: dayKey(addMin(noon, -DAY_NAV_BACK * 24 * 60)), max: dayKey(addMin(noon, DAY_NAV_AHEAD * 24 * 60)) }
}

/** Titre de la journée affichée : « Aujourd'hui », « Demain », « Hier », sinon le jour de la semaine (« Jeudi »). */
export function dayTitle(day: string, today: string): string {
  if (day === today) return "Aujourd'hui"
  const noon = atParis(today, '12:00')
  if (day === dayKey(addMin(noon, 24 * 60))) return 'Demain'
  if (day === dayKey(addMin(noon, -24 * 60))) return 'Hier'
  const w = fmtLongDay(atParis(day, '12:00')).split(' ')[0]
  return w.charAt(0).toUpperCase() + w.slice(1)
}
