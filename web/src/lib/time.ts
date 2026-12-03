// Toutes les heures sont affichées à l'heure de Paris, quel que soit le fuseau de l'appareil.
export const TZ = 'Europe/Paris'
export const MIN = 60_000

const timeFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' })
const longDayFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' })
const partsFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

type D = Date | string | number
const toDate = (d: D) => (d instanceof Date ? d : new Date(d))

/** « 10:42 » */
export const fmtTime = (d: D) => timeFmt.format(toDate(d))
/** « jeu. 26 nov. » */
export const fmtDay = (d: D) => dayFmt.format(toDate(d))
/** « jeudi 26 novembre » */
export const fmtLongDay = (d: D) => longDayFmt.format(toDate(d))

function parisParts(d: Date) {
  const p = Object.fromEntries(partsFmt.formatToParts(d).map((x) => [x.type, x.value]))
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, s: +p.second }
}

/** Décalage de Paris par rapport à UTC (en minutes) à cet instant. */
export function parisOffset(d: Date): number {
  const p = parisParts(d)
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s)
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / MIN)
}

/** Clé du jour à Paris : « 2026-11-26 ». */
export function dayKey(d: D): string {
  const p = parisParts(toDate(d))
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`
}

/** Instant correspondant à une heure locale de Paris (« 14:00 ») un jour donné (« 2026-11-26 »). */
export function atParis(day: string, hhmm: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  const [h, min] = hhmm.split(':').map(Number)
  const guess = new Date(Date.UTC(y, m - 1, d, h, min))
  const first = new Date(guess.getTime() - parisOffset(guess) * MIN)
  // second passage pour les jours de changement d'heure
  return new Date(guess.getTime() - parisOffset(first) * MIN)
}

export const addMin = (d: D, minutes: number) => new Date(toDate(d).getTime() + minutes * MIN)

/** Arrondit à la prochaine tranche (15 min par défaut). */
export function ceilTo(d: D, step = 15): Date {
  const t = toDate(d).getTime()
  const s = step * MIN
  return new Date(Math.ceil(t / s) * s)
}

/** « 1 h 08 », « 25 min » */
export function fmtDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / MIN))
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} min`
  return `${h} h ${String(m).padStart(2, '0')}`
}

/** « il y a 4 min », « à l'instant » */
export function fmtAgo(d: D, now: D = new Date()): string {
  const m = Math.round((toDate(now).getTime() - toDate(d).getTime()) / MIN)
  if (m < 1) return "à l'instant"
  if (m < 60) return `il y a ${m} min`
  return `il y a ${fmtDuration(m * MIN)}`
}

/** Fraîcheur d'une donnée : « Mis à jour il y a 12 min », « … à 09:15 », « … hier à 18:15 », « … le lun. 1 déc. » */
export function fmtSynced(d: D, now: D = new Date()): string {
  const at = toDate(d)
  const m = Math.round((toDate(now).getTime() - at.getTime()) / MIN)
  if (m < 60) return `Mis à jour ${fmtAgo(at, now)}`
  if (dayKey(at) === dayKey(now)) return `Mis à jour à ${fmtTime(at)}`
  if (dayKey(at) === dayKey(addMin(now, -24 * 60))) return `Mis à jour hier à ${fmtTime(at)}`
  return `Mis à jour le ${fmtDay(at)}`
}

/**
 * Jours où l'on peut réserver : d'aujourd'hui au dimanche de la semaine en cours (règle de la base,
 * presence_max_weeks_ahead = 0), sans le samedi ni le dimanche sauf si c'est aujourd'hui.
 */
export function reservableDays(now: D): string[] {
  const out: string[] = []
  const today = dayKey(now)
  let cur = atParis(today, '12:00')
  for (;;) {
    const wd = new Date(cur).getUTCDay()
    if (wd !== 0 && wd !== 6) out.push(dayKey(cur))
    else if (dayKey(cur) === today) out.push(today)
    if (wd === 0) break
    cur = addMin(cur, 24 * 60)
  }
  return out
}

/** Jours ouvrés proposés pour un créneau : aujourd'hui puis les 3 suivants (hors week-end). */
export function nextSchoolDays(now: D, count = 4): string[] {
  const out: string[] = []
  let cur = atParis(dayKey(now), '12:00')
  while (out.length < count) {
    const wd = new Date(cur).getUTCDay()
    if (wd !== 0 && wd !== 6) out.push(dayKey(cur))
    cur = addMin(cur, 24 * 60)
  }
  return out
}
