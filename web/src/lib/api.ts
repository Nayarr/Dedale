import { supabase } from './supabase'
import { atParis, dayKey } from './time'
import { DAY_END, DAY_START } from './rooms'
import type { Announcement, ClassRow, FreeRoom, LivePresence, Presence, PresenceMode, Profile, Promo, PromoClass, Report, Room, RoomStatus, TeacherClass, TeacherStatus } from './types'

/** Message lisible à partir d'une erreur Supabase (les fonctions SQL lèvent des messages en français). */
export function errorMessage(e: unknown): string {
  if (!e) return 'Erreur inconnue'
  if (typeof e === 'string') return e
  const m = (e as { message?: string }).message
  if (m && /fetch|network|Failed to/i.test(m)) return 'Connexion impossible. Vérifie ta connexion internet.'
  return m ?? 'Erreur inconnue'
}

async function run<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error(errorMessage(error))
  return data as T
}

export const api = {
  rooms: () => run<Room[]>(supabase.from('rooms').select('id,building_id,floor,label,bookable,part_of').eq('active', true).order('id')),

  roomStatus: (at?: Date) => run<RoomStatus[]>(supabase.rpc('room_status', at ? { p_at: at.toISOString() } : {})),

  freeRooms: (from: Date, to: Date) =>
    run<FreeRoom[]>(supabase.rpc('free_rooms', { p_from: from.toISOString(), p_to: to.toISOString() })),

  livePresences: () => run<LivePresence[]>(supabase.from('live_presences').select('*').order('starts_at')),

  activeReports: () =>
    run<Report[]>(
      supabase.from('reports').select('id,room_id,kind,note,created_at,expires_at').gt('expires_at', new Date().toISOString()),
    ),

  announcements: async () => {
    const now = new Date().toISOString()
    const rows = await run<Announcement[]>(
      supabase.from('announcements').select('*').lte('starts_at', now).or(`ends_at.is.null,ends_at.gt.${now}`).order('starts_at', { ascending: false }),
    )
    return rows
  },

  /** Premier et dernier jour couverts par les emplois du temps récupérés (null si aucun cours). */
  classesSpan: async (): Promise<{ first: string; last: string } | null> => {
    const one = (asc: boolean) =>
      run<{ starts_at: string }[]>(supabase.from('classes').select('starts_at').order('starts_at', { ascending: asc }).limit(1))
    const [a, b] = await Promise.all([one(true), one(false)])
    return a[0] && b[0] ? { first: dayKey(a[0].starts_at), last: dayKey(b[0].starts_at) } : null
  },

  /** Dernière récupération de la semaine (lundi 'YYYY-MM-DD') d'une promo sur Formadep, null si jamais. */
  weekSyncedAt: async (promoId: number, monday: string): Promise<string | null> => {
    const rows = await run<{ synced_at: string }[]>(
      supabase.from('week_syncs').select('synced_at').eq('promo_id', promoId).eq('week_start', monday).limit(1),
    )
    return rows[0]?.synced_at ?? null
  },

  /** Dernière récupération Formadep des séances d'une semaine (lundi 'YYYY-MM-DD') d'une promo, null si aucune séance. */
  weekScrapedAt: (promoId: number, monday: string) =>
    run<string | null>(supabase.rpc('week_scraped_at', { p_promo_id: promoId, p_week_start: monday })),

  /**
   * Bouton « Actualiser » : relance la récupération de la semaine sur Formadep (environ une minute).
   * « recent » : une actualisation a déjà été demandée il y a moins de 5 minutes, elle arrive.
   */
  refreshWeek: async (promoId: number, monday: string): Promise<{ status: 'started' | 'recent'; requested_at?: string | null }> => {
    const { data, error } = await supabase.functions.invoke<{ status?: 'started' | 'recent'; requested_at?: string | null; error?: string }>('refresh-week', {
      body: { promo_id: promoId, week_start: monday },
    })
    if (error) {
      const body = await (error as { context?: Response }).context?.json?.().catch(() => null)
      throw new Error(body?.error ?? errorMessage(error))
    }
    return { status: data?.status ?? 'started', requested_at: data?.requested_at }
  },

  /** Séances d'une journée (toutes salles, ou une seule). */
  /** Cours d'un jour, éventuellement limités à une salle ou à une famille de salles (006, 006 bis, 006 / 006 bis). */
  dayClasses: async (day: string, roomId?: string | string[]) => {
    let q = supabase
      .from('classes')
      .select('id,room_id,starts_at,ends_at,module,kind,cancelled,promos(name)')
      .not('room_id', 'is', null)
      .lt('starts_at', atParis(day, DAY_END).toISOString())
      .gt('ends_at', atParis(day, DAY_START).toISOString())
      .order('starts_at')
    if (Array.isArray(roomId)) q = q.in('room_id', roomId)
    else if (roomId) q = q.eq('room_id', roomId)
    type Row = ClassRow & { promos: { name: string } | null }
    const rows = await run<Row[]>(q as unknown as PromiseLike<{ data: Row[] | null; error: unknown }>)
    return rows.map(({ promos, ...c }) => ({ ...c, promo_name: promos?.name ?? null }))
  },

  profile: (id: string) =>
    run<Profile>(supabase.from('profiles').select('id,display_name,dnd_banned_until,onboarded_at,promo_id,group_td,group_tp').eq('id', id).single()),
  /** Formation pour l'emploi du temps (seules ces colonnes du profil sont modifiables). */
  setFormation: (id: string, f: { promo_id: number | null; group_td: string | null; group_tp: string | null }) =>
    run<Profile>(
      supabase.from('profiles').update(f).eq('id', id).select('id,display_name,dnd_banned_until,onboarded_at,promo_id,group_td,group_tp').single(),
    ),
  promos: () => run<Promo[]>(supabase.from('promos').select('id,department_id,name').order('name')),
  /** Intitulés des séances d'une promo, pour en déduire ses groupes. */
  promoModules: (promoId: number) => run<{ module: string; n: number }[]>(supabase.rpc('promo_modules', { p_promo_id: promoId })),
  /** Séances d'une promo sur une période (annulées comprises, pour les signaler). */
  promoClasses: (promoId: number, from: Date, to: Date) =>
    run<PromoClass[]>(
      supabase
        .from('classes')
        .select('id,room_id,room_raw,starts_at,ends_at,module,kind,teacher,cancelled')
        .eq('promo_id', promoId)
        .lt('starts_at', to.toISOString())
        .gt('ends_at', from.toISOString())
        .order('starts_at'),
    ),

  /** Présence en cours ou à venir de l'utilisateur. */
  myLivePresence: async (uid: string) => {
    const rows = await run<LivePresence[]>(supabase.from('live_presences').select('*').eq('user_id', uid).order('starts_at').limit(1))
    return rows[0] ?? null
  },

  myLastPresence: async (uid: string) => {
    const rows = await run<Presence[]>(supabase.from('presences').select('*').eq('user_id', uid).order('starts_at', { ascending: false }).limit(1))
    return rows[0] ?? null
  },

  startPresence: (a: { roomId: string; mode: PresenceMode; endsAt: Date; startsAt?: Date; groupSize: number; note?: string }) =>
    run<Presence>(
      supabase.rpc('start_presence', {
        p_room_id: a.roomId,
        p_mode: a.mode,
        p_ends_at: a.endsAt.toISOString(),
        p_starts_at: a.startsAt?.toISOString() ?? null,
        p_group_size: a.groupSize,
        p_note: a.note?.trim() || null,
      }),
    ),

  checkIn: (id: string) => run<Presence>(supabase.rpc('check_in', { p_presence_id: id })),
  leave: (id: string) => run<Presence>(supabase.rpc('leave_presence', { p_presence_id: id })),
  extend: (id: string, endsAt: Date) => run<Presence>(supabase.rpc('extend_presence', { p_presence_id: id, p_ends_at: endsAt.toISOString() })),
  report: (roomId: string, kind: 'occupied' | 'empty', note?: string) =>
    run<Report>(supabase.rpc('report_room', { p_room_id: roomId, p_kind: kind, p_note: note?.trim() || null })),

  /** Profs dont le nom contient `query`, ou liste exacte (profs suivis). */
  teacherStatus: (a: { query?: string; names?: string[]; at?: Date }) =>
    run<TeacherStatus[]>(
      supabase.rpc('teacher_status', {
        p_query: a.query?.trim() || null,
        p_names: a.names ?? null,
        ...(a.at ? { p_at: a.at.toISOString() } : {}),
      }),
    ),

  teacherClasses: (name: string, from: Date, to: Date) =>
    run<TeacherClass[]>(supabase.rpc('teacher_classes', { p_name: name, p_from: from.toISOString(), p_to: to.toISOString() })),
}
