/*
 * Signaler un bug de l'appli (écrans 59 à 61). Seulement les bugs : une salle occupée se signale depuis sa fiche.
 * L'appli joint d'elle-même l'écran concerné, la version, le navigateur et, après un plantage, l'erreur.
 * Hors ligne, le signalement attend dans le navigateur et part au retour de la connexion (sans capture).
 */
import { supabase } from './supabase'

export const BUG_AREAS = [
  { id: 'accueil', label: 'Accueil' },
  { id: 'salles', label: 'Salles' },
  { id: 'carte', label: 'Carte' },
  { id: 'edt', label: 'EDT' },
  { id: 'profs', label: 'Profs' },
  { id: 'connexion', label: 'Connexion' },
  { id: 'autre', label: 'Autre' },
] as const
export type BugArea = (typeof BUG_AREAS)[number]['id']

export const BUG_SCREEN_LABEL: Record<BugArea, string> = {
  accueil: 'Accueil',
  salles: 'Salles',
  carte: 'Carte',
  edt: 'Emploi du temps',
  profs: 'Profs',
  connexion: 'Connexion',
  autre: 'Autre',
}

/** Partie de l'appli correspondant à une adresse (null : on laisse l'étudiant choisir). */
export function areaFromPath(path: string): BugArea | null {
  const seg = path.split('/').filter(Boolean)[0] ?? ''
  if (seg === '') return 'accueil'
  if (seg === 'salles' || seg === 'salle' || seg === 'presence') return 'salles'
  if (seg === 'carte') return 'carte'
  if (seg === 'edt') return 'edt'
  if (seg === 'profs') return 'profs'
  return null
}

/** Ce qu'on sait de l'écran d'où vient l'étudiant : passé à /moi/bug dans l'état de navigation. */
export type BugOrigin = { path: string; error?: string }

export type BugContext = {
  path: string | null
  version: string
  user_agent: string
  viewport: string
  standalone: boolean
  online: boolean
  at: string
  error?: string
}

const version = () => (typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev')

export function bugContext(origin: BugOrigin | null, now = new Date()): BugContext {
  const standalone = typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches
  return {
    path: origin?.path ?? null,
    version: version(),
    user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    viewport: typeof window !== 'undefined' ? `${window.innerWidth}×${window.innerHeight}` : '',
    standalone: !!standalone,
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    at: now.toISOString(),
    ...(origin?.error ? { error: origin.error.slice(0, 2000) } : {}),
  }
}

/** Navigateur et appareil en clair, pour l'encadré « Joint automatiquement ». */
export function describeDevice(ua: string): string {
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\/|FxiOS/.test(ua)
      ? 'Firefox'
      : /Chrome\/|CriOS/.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Navigateur'
  const device = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Mac OS X/.test(ua)
          ? 'Mac'
          : /Windows/.test(ua)
            ? 'Windows'
            : /Linux/.test(ua)
              ? 'Linux'
              : null
  return device ? `${browser}, ${device}` : browser
}

export type BugDraft = { area: BugArea; description: string; context: BugContext }

// ---------- File d'attente hors ligne ----------
const QUEUE_KEY = 'sr:bug-queue'

export function readQueue(storage: Pick<Storage, 'getItem'> = localStorage): BugDraft[] {
  try {
    const v = JSON.parse(storage.getItem(QUEUE_KEY) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
function writeQueue(items: BugDraft[], storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage) {
  if (items.length) storage.setItem(QUEUE_KEY, JSON.stringify(items.slice(-10)))
  else storage.removeItem(QUEUE_KEY)
}
export function enqueueBug(draft: BugDraft, storage: Storage = localStorage) {
  writeQueue([...readQueue(storage), draft], storage)
}

async function insertBug(draft: BugDraft, screenshotPath: string | null): Promise<number> {
  const { data, error } = await supabase
    .from('bug_reports')
    .insert({ area: draft.area, description: draft.description.trim(), context: draft.context, screenshot_path: screenshotPath })
    .select('id')
    .single()
  if (error) throw new Error(error.message)
  return (data as { id: number }).id
}

/** Envoie le signalement (et sa capture) ; renvoie son numéro. */
export async function sendBug(draft: BugDraft, userId: string, screenshot: File | null): Promise<number> {
  let path: string | null = null
  if (screenshot) {
    const ext = screenshot.type === 'image/png' ? 'png' : screenshot.type === 'image/webp' ? 'webp' : 'jpg'
    path = `${userId}/${Date.now()}.${ext}`
    const { error } = await supabase.storage.from('bug-screenshots').upload(path, screenshot, { contentType: screenshot.type })
    // la capture aide mais n'est pas indispensable : on envoie le texte même si elle ne passe pas
    if (error) path = null
  }
  return insertBug(draft, path)
}

/** Envoie les signalements mis de côté hors ligne ; ceux qui échouent restent dans la file. */
export async function flushBugQueue(): Promise<number> {
  const items = readQueue()
  if (!items.length) return 0
  const left: BugDraft[] = []
  let sent = 0
  for (const it of items) {
    try {
      await insertBug(it, null)
      sent++
    } catch {
      left.push(it)
    }
  }
  writeQueue(left)
  return sent
}

export const SCREENSHOT_MAX = 5 * 1024 * 1024
