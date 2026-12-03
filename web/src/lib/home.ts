import type { BuildingId, PromoClass, RoomStatus } from './types'
import { BUILDING_ORDER } from './rooms'
import { concerns, parseModule } from './edt'
import { MIN, addMin, dayKey, fmtDay } from './time'

/** Prochain cours du groupe (ou celui en cours) : séances non annulées qui concernent le groupe, pas encore finies. */
export function nextClassFor<C extends Pick<PromoClass, 'module' | 'starts_at' | 'ends_at' | 'cancelled'>>(
  classes: C[],
  td: string,
  tp: string | null,
  now: Date,
): C | null {
  return (
    classes
      .filter((c) => !c.cancelled && new Date(c.ends_at) > now && concerns(c.module, td, tp))
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0] ?? null
  )
}

/** Quand commence le cours : « En cours », « Dans 18 min », « Aujourd'hui », « Demain », sinon « lun. 7 déc. ». */
export function startsLabel(startsAt: string, endsAt: string, now: Date): string {
  const start = new Date(startsAt)
  if (start <= now && new Date(endsAt) > now) return 'En cours'
  const min = Math.round((start.getTime() - now.getTime()) / MIN)
  if (min < 60 && dayKey(start) === dayKey(now)) return `Dans ${Math.max(1, min)} min`
  if (dayKey(start) === dayKey(now)) return "Aujourd'hui"
  if (dayKey(start) === dayKey(addMin(now, 24 * 60))) return 'Demain'
  const d = fmtDay(start)
  return d.charAt(0).toUpperCase() + d.slice(1)
}

/** « R3.04 Qualité de dév. » -> code « R3.04 » et intitulé « Qualité de dév. » (code seul si pas d'intitulé). */
export function courseParts(module: string): { code: string; name: string | null } {
  const course = parseModule(module).course
  const m = course.match(/^((?:R|SA[EÉ])\s?[\d.A-Z]*\d)\s+(.+)$/i)
  return m ? { code: m[1], name: m[2] } : { code: course, name: null }
}

/** Salles réservables libres maintenant (libres ou partagées), par bâtiment. */
export function freeByBuilding(statuses: RoomStatus[], bookable: Set<string>): Record<BuildingId, number> {
  const out = Object.fromEntries(BUILDING_ORDER.map((b) => [b, 0])) as Record<BuildingId, number>
  for (const s of statuses) {
    if (bookable.has(s.room_id) && (s.status === 'free' || s.status === 'shared')) out[s.building_id]++
  }
  return out
}

/** « Rayan O. » -> « Rayan » */
export const firstName = (displayName: string | null | undefined) => displayName?.trim().split(/\s+/)[0] ?? ''
