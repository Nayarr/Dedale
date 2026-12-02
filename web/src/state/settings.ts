import { useCallback, useSyncExternalStore } from 'react'
import type { BuildingId } from '../lib/types'

export interface Settings {
  notifications: boolean
  classReminder: boolean
  defaultBuilding: BuildingId | null
  installDismissed: boolean
  followedTeachers: string[]
  /** apparence : celle de l'appareil (par défaut), claire ou sombre */
  theme: ThemePref
}

export type ThemePref = 'system' | 'light' | 'dark'

const KEY = 'sr:settings'
const DEFAULTS: Settings = { notifications: false, classReminder: true, defaultBuilding: null, installDismissed: false, followedTeachers: [], theme: 'system' }
const listeners = new Set<() => void>()

function read(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return DEFAULTS
  }
}
let current = read()

export function getSettings() {
  return current
}

export function setSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* stockage indisponible : réglage gardé pour la session */
  }
  listeners.forEach((l) => l())
}

export function useSettings(): [Settings, (p: Partial<Settings>) => void] {
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
  return [s, useCallback(setSettings, [])]
}
