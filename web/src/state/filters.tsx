import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type { BuildingId } from '../lib/types'
import { addMin, atParis, dayKey, fmtDay, fmtTime } from '../lib/time'
import { getSettings } from './settings'

export interface Slot {
  mode: 'now' | 'later'
  /** durée en minutes (mode « maintenant ») */
  duration: number
  /** jour « 2026-11-26 » et heures « 14:00 » (mode « plus tard ») */
  day: string
  from: string
  to: string
}

export interface Filters {
  slot: Slot
  building: BuildingId | null
  floor: number | null
}

interface FiltersState extends Filters {
  setSlot: (s: Slot) => void
  setBuilding: (b: BuildingId | null) => void
  setFloor: (f: number | null) => void
}

const Ctx = createContext<FiltersState | null>(null)

export function defaultSlot(now = new Date()): Slot {
  return { mode: 'now', duration: 120, day: dayKey(now), from: '14:00', to: '16:00' }
}

export function FiltersProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<Slot>(() => defaultSlot())
  const [building, setBuilding] = useState<BuildingId | null>(() => getSettings().defaultBuilding)
  const [floor, setFloor] = useState<number | null>(null)
  return <Ctx.Provider value={{ slot, building, floor, setSlot, setBuilding, setFloor }}>{children}</Ctx.Provider>
}

export function useFilters() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useFilters hors FiltersProvider')
  return v
}

/** Début et fin du créneau recherché. */
export function slotRange(s: Slot, now: Date): { from: Date; to: Date } {
  if (s.mode === 'now') return { from: now, to: addMin(now, s.duration) }
  return { from: atParis(s.day, s.from), to: atParis(s.day, s.to) }
}

export function useSlotRange(now: Date) {
  const { slot } = useFilters()
  // arrondi à la minute pour ne pas relancer les requêtes à chaque rendu
  const minute = Math.floor(now.getTime() / 60_000)
  return useMemo(() => slotRange(slot, new Date(minute * 60_000)), [slot, minute])
}

export function slotLabel(s: Slot, now: Date): string {
  const { from, to } = slotRange(s, now)
  if (s.mode === 'now') return `${fmtTime(from)} → ${fmtTime(to)}`
  const day = s.day === dayKey(now) ? "aujourd'hui" : fmtDay(from)
  return `${day} · ${fmtTime(from)} → ${fmtTime(to)}`
}

export const durationLabel = (m: number) => (m < 60 ? `${m} min` : m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60}`)
