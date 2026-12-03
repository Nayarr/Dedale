// Emploi du temps par groupe : les groupes ne sont pas une donnée à part dans Formadep, ils sont au début
// de l'intitulé de chaque séance : « FI1A-FI1A2-R1.05-SQL » = groupe de TD FI1A, demi-groupe de TP FI1A2.
// Exemples réels : RT1B-RT1B1-…, RT2A-RTI2A1-…, TDA-TPA1-…, CH1GB-CH1GB2-…, FA3 GC2F-FA3 GC2F 1-…, CH2AltG1-CH2AltG1TP1-…

export interface ParsedModule {
  /** groupe de TD (premier segment), null si l'intitulé n'a pas de groupe */
  td: string | null
  /** demi-groupe de TP (deuxième segment), null si la séance est pour tout le groupe */
  tp: string | null
  /** intitulé du cours sans les groupes (« R1.05 SQL ») */
  course: string
}

const norm = (s: string) => s.replace(/\s+/g, '').toUpperCase()
function commonPrefix(a: string, b: string): number {
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return i
}

/** Le deuxième segment est-il un demi-groupe de TP du groupe `td` (et pas un code de cours comme R5A02) ? */
export function isTpOf(seg: string, td: string): boolean {
  const s = norm(seg)
  if (!/\d$/.test(s) || /[.]/.test(s) || s.length > 16) return false
  return commonPrefix(s, norm(td)) >= 2 || /^TP[A-Z]?\d/.test(s)
}

/** Code de cours (« R5A09 », « R1.01 », « SAE5.01 », « SAÉ 13 ») et pas un groupe. */
export const isCourseCode = (seg: string) => /^(R|SA[EÉ])\s?\d/i.test(seg.trim())

/**
 * Lettre de parcours d'un code de cours : « R5A09 » -> A, « R5C08 » -> C, « SAE3.A.01 » -> A ; null sans lettre
 * (« R1.01 », « SAE5.01 »). Sert aux séances mutualisées, qui arrivent sans groupe.
 */
export function parcoursOf(module: string): string | null {
  return module.trim().match(/^(?:R|SA[EÉ])\s?\d+\.?([A-Z])\.?\d/i)?.[1]?.toUpperCase() ?? null
}

export function parseModule(module: string): ParsedModule {
  const parts = module.split('-')
  if (parts.length < 2) return { td: null, tp: null, course: module.trim() }
  const td = parts[0]!.trim()
  // séance sans groupe (cours mutualisé « R5A09-VirtAv », « SAE5.01 ») : le premier segment est le code du cours
  if (!td || td.length > 16 || isCourseCode(td)) return { td: null, tp: null, course: module.trim().replace(/-/g, ' ').replace(/\s+/g, ' ') }
  let rest = parts.slice(1)
  let tp: string | null = null
  if (rest.length >= 2 && isTpOf(rest[0]!, td)) {
    tp = rest[0]!.trim()
    rest = rest.slice(1)
  }
  const course = rest
    .join('-')
    .trim()
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
  return { td, tp, course: course || module.trim() }
}

export interface GroupOption {
  td: string
  /** libellé court (« A ») quand les groupes de la promo ne diffèrent que par leur fin */
  label: string
  tps: { tp: string; label: string }[]
  /** nombre de séances du groupe (toutes semaines récupérées) */
  n: number
}

/** Groupes de TD (et leurs demi-groupes) d'une promo, d'après les intitulés de ses séances. */
export function groupsOf(modules: { module: string; n: number }[]): GroupOption[] {
  const map = new Map<string, { tps: Set<string>; n: number }>()
  for (const { module, n } of modules) {
    const p = parseModule(module)
    if (!p.td) continue
    const g = map.get(p.td) ?? { tps: new Set<string>(), n: 0 }
    g.n += n
    if (p.tp) g.tps.add(p.tp)
    map.set(p.td, g)
  }
  const tds = [...map.keys()].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))
  const prefix = tds.length > 1 ? tds.reduce((acc, t) => acc.slice(0, commonPrefix(acc, t)), tds[0]!) : ''
  const short = (t: string) => {
    const rest = t.slice(prefix.length).trim()
    return prefix && rest.length >= 1 && rest.length <= 2 ? rest : t
  }
  return tds.map((td) => {
    const g = map.get(td)!
    const tps = [...g.tps]
      .sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))
      .map((tp) => ({ tp, label: tp.match(/(\d+)\s*$/)?.[1] ?? tp }))
    return { td, label: short(td), tps, n: g.n }
  })
}

/** La séance concerne-t-elle ce groupe (et ce demi-groupe, s'il est donné) ? */
export function concerns(module: string, td: string, tp: string | null): boolean {
  const p = parseModule(module)
  if (!p.td) {
    // séance sans groupe : toute la promo, sauf un cours de parcours (« R5A09 » = parcours A)
    // quand le groupe finit par une lettre de parcours (FA3A, FI3C) : seulement le groupe de même lettre
    const letter = parcoursOf(p.course)
    const groupLetter = td.trim().match(/([A-Z])$/)?.[1]
    return !letter || !groupLetter || letter === groupLetter
  }
  if (p.td !== td) return false
  return !p.tp || !tp || p.tp === tp
}

/** Code affiché du groupe choisi (« FI1A2 », « FA3A », « FA3 GC2F 1 »). */
export const groupCode = (td: string | null, tp: string | null) => tp ?? td ?? ''

export interface PromoLabel {
  /** 1, 2, 3, ou null (licence pro, échange…) */
  year: number | null
  alt: boolean
  label: string
}

/** « BUT Info FA2 » -> 2e année · alternance ; « CH3 MPF » -> 3e année · MPF ; « LP CAC » -> LP CAC. */
export function promoLabel(name: string): PromoLabel {
  if (/^(LP|ESIPE|EXT|indispo|Equipe)\b/i.test(name)) return { year: null, alt: false, label: name }
  const y = name.match(/([1-3])(?!\d)/)
  if (!y) return { year: null, alt: false, label: name }
  const year = Number(y[1])
  const alt = /alt|\bFA\d/i.test(name)
  const extra = name
    .replace(/^BUT\s+\S+\s*/i, '')
    .replace(/^(CH|GEA|RT|RTAlt|FI|FA)?\s*[1-3]/i, '')
    .replace(/alt/i, '')
    .trim()
  const label = `${year === 1 ? '1re' : `${year}e`} année${year > 1 ? (alt ? ' · alternance' : ' · initiale') : ''}${extra ? ` · ${extra}` : ''}`
  return { year, alt, label }
}

/** Promos triées : années dans l'ordre (initiale avant alternance), puis les autres formations. */
export function sortPromos<T extends { name: string }>(promos: T[]): T[] {
  const key = (p: T) => {
    const l = promoLabel(p.name)
    return [l.year ?? 9, l.alt ? 1 : 0, p.name] as const
  }
  return [...promos].sort((a, b) => {
    const ka = key(a)
    const kb = key(b)
    return ka[0] - kb[0] || ka[1] - kb[1] || ka[2].localeCompare(kb[2], 'fr', { numeric: true })
  })
}

/** Département Formadep -> BUT et bâtiment (couleur). */
export const DEPARTMENTS: Record<number, { label: string; short: string; building: 'INFO' | 'RT' | 'CHIMIE' | 'GEA'; sub: string }> = {
  32: { label: 'BUT Informatique', short: 'Info', building: 'INFO', sub: 'Bâtiment Info' },
  14: { label: 'BUT Réseaux et Télécoms', short: 'R&T', building: 'RT', sub: 'Bâtiment R&T' },
  2: { label: 'BUT Chimie', short: 'Chimie', building: 'CHIMIE', sub: 'Bâtiment Chimie' },
  31: { label: 'BUT GEA', short: 'GEA', building: 'GEA', sub: 'Gestion des entreprises et des administrations' },
}

/** Ordre d'affichage des BUT (comme les bâtiments : Info, R&T, Chimie, GEA). */
export const DEPT_ORDER = [32, 14, 2, 31]

/** « TP · demi-groupe 2 », « TD · groupe A », « Autonomie »… pour l'étiquette d'une séance. */
export function sessionTag(module: string, kind: string | null, teacher: string | null, groups: GroupOption[]): string {
  const p = parseModule(module)
  const k = kind?.match(/^(TP|TD|CM|Projet)/i)?.[1]
  const g = groups.find((x) => x.td === p.td)
  if (/autonomie/i.test(teacher ?? '')) return 'En autonomie'
  if (p.tp) return `${k ?? 'TP'} · demi-groupe ${g?.tps.find((t) => t.tp === p.tp)?.label ?? p.tp}`
  if (p.td) return `${k ?? 'TD'} · groupe ${g?.label ?? p.td}`
  const letter = parcoursOf(p.course)
  return k ?? (letter ? `Cours commun · parcours ${letter}` : 'Toute la promo')
}

export type DayItem<C> =
  | { kind: 'class'; start: Date; end: Date; c: C; now: boolean }
  | { kind: 'pause' | 'free'; start: Date; end: Date }

/**
 * Journée d'un groupe : ses séances dans l'ordre, et entre deux séances une « pause » (15 min ou moins)
 * ou un trou « pas de cours ». Les séances qui se chevauchent (demi-groupes) restent l'une après l'autre.
 */
export function daySegments<C extends { starts_at: string; ends_at: string }>(classes: C[], now: Date, pauseMax = 15): DayItem<C>[] {
  const sorted = [...classes].sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.ends_at.localeCompare(b.ends_at))
  const out: DayItem<C>[] = []
  let cursor: Date | null = null
  for (const c of sorted) {
    const start = new Date(c.starts_at)
    const end = new Date(c.ends_at)
    if (cursor && start > cursor) {
      const gap = (start.getTime() - cursor.getTime()) / 60_000
      out.push({ kind: gap <= pauseMax ? 'pause' : 'free', start: cursor, end: start })
    }
    out.push({ kind: 'class', start, end, c, now: now >= start && now < end })
    if (!cursor || end > cursor) cursor = end
  }
  return out
}
