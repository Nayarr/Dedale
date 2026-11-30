import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { api } from '../lib/api'
import { dayKey } from '../lib/time'
import type { Announcement, ClassRow, LivePresence, Report, Room, RoomStatus } from '../lib/types'
import { useAuth } from './auth'
import { useOnline } from './hooks'

export interface SiteSnapshot {
  rooms: Room[]
  statuses: RoomStatus[]
  live: LivePresence[]
  reports: Report[]
  announcements: Announcement[]
  classes: ClassRow[]
  day: string
  updatedAt: string
}

/** Une présence qui commence dans moins d'une heure devient « ma présence » (carte à valider). */
export const IMMINENT_MIN = 60

interface SiteState {
  data: SiteSnapshot | null
  loading: boolean
  /** true quand les données affichées viennent du cache (pas de réseau ou erreur serveur). */
  stale: boolean
  online: boolean
  error: string | null
  myPresence: LivePresence | null
  /** mes réservations plus tard dans la semaine (au-delà d'une heure), de la plus proche à la plus lointaine */
  myReservations: LivePresence[]
  refresh: () => Promise<void>
  roomsById: Map<string, Room>
}

const CACHE_KEY = 'sr:cache'
const Ctx = createContext<SiteState | null>(null)

function readCache(): SiteSnapshot | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    return raw ? (JSON.parse(raw) as SiteSnapshot) : null
  } catch {
    return null
  }
}

export function SiteProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const uid = session?.user.id
  const online = useOnline()
  const [data, setData] = useState<SiteSnapshot | null>(() => readCache())
  const [loading, setLoading] = useState(true)
  const [stale, setStale] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const roomsRef = useRef<Room[] | null>(null)
  const inFlight = useRef<Promise<void> | null>(null)

  const refresh = useCallback(async () => {
    if (!uid) return
    if (inFlight.current) return inFlight.current
    const p = (async () => {
      const day = dayKey(new Date())
      try {
        const [rooms, statuses, live, reports, announcements, classes] = await Promise.all([
          roomsRef.current ? Promise.resolve(roomsRef.current) : api.rooms(),
          api.roomStatus(),
          api.livePresences(),
          api.activeReports(),
          api.announcements(),
          api.dayClasses(day),
        ])
        roomsRef.current = rooms
        const snap: SiteSnapshot = { rooms, statuses, live, reports, announcements, classes, day, updatedAt: new Date().toISOString() }
        setData(snap)
        setStale(false)
        setError(null)
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify(snap))
        } catch {
          /* cache plein : pas grave */
        }
      } catch (e) {
        setStale(true)
        setError((e as Error).message)
      } finally {
        setLoading(false)
        inFlight.current = null
      }
    })()
    inFlight.current = p
    return p
  }, [uid])

  // chargement initial, puis toutes les minutes (les cours commencent / finissent)
  useEffect(() => {
    if (!uid) return
    void refresh()
    const t = setInterval(() => void refresh(), 60_000)
    const onVisible = () => document.visibilityState === 'visible' && void refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [uid, refresh])

  useEffect(() => {
    if (online && uid) void refresh()
  }, [online, uid, refresh])

  // temps réel : présences et signalements
  useEffect(() => {
    if (!uid) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const bump = () => {
      clearTimeout(timer)
      timer = setTimeout(() => void refresh(), 300)
    }
    const ch = supabase
      .channel('site')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'presences' }, bump)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reports' }, bump)
      .subscribe()
    return () => {
      clearTimeout(timer)
      void supabase.removeChannel(ch)
    }
  }, [uid, refresh])

  // Ma présence « du moment » : en cours, ou qui commence dans l'heure (à valider sur place).
  // Les réservations plus lointaines de la semaine sont listées à part.
  const minute = Math.floor(Date.now() / 60_000)
  const { myPresence, myReservations } = useMemo(() => {
    const mine = (data?.live ?? []).filter((p) => p.user_id === uid).sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    const soon = minute * 60_000 + IMMINENT_MIN * 60_000
    const current = mine.find((p) => new Date(p.starts_at).getTime() <= soon) ?? null
    return { myPresence: current, myReservations: mine.filter((p) => p !== current && new Date(p.starts_at).getTime() > soon) }
  }, [data, uid, minute])
  const roomsById = useMemo(() => new Map((data?.rooms ?? []).map((r) => [r.id, r])), [data])

  return (
    <Ctx.Provider value={{ data, loading: loading && !data, stale: stale || !online, online, error, myPresence, myReservations, refresh, roomsById }}>
      {children}
    </Ctx.Provider>
  )
}

export function useSite() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useSite hors SiteProvider')
  return v
}
