import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { groupsOf, type GroupOption } from '../lib/edt'
import type { Promo } from '../lib/types'

// Promos et groupes changent rarement : gardés en mémoire pour la session.
let promosCache: Promise<Promo[]> | null = null
const groupsCache = new Map<number, Promise<GroupOption[]>>()

export function usePromos(): Promo[] | null {
  const [promos, setPromos] = useState<Promo[] | null>(null)
  useEffect(() => {
    let alive = true
    promosCache ??= api.promos().catch((e) => {
      promosCache = null
      throw e
    })
    promosCache.then((p) => alive && setPromos(p)).catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  return promos
}

/** Groupes de TD (et demi-groupes) d'une promo ; null pendant le chargement. */
export function useGroups(promoId: number | null): GroupOption[] | null {
  const [state, setState] = useState<{ id: number; groups: GroupOption[] } | null>(null)
  useEffect(() => {
    if (promoId == null) return
    let alive = true
    let p = groupsCache.get(promoId)
    if (!p) {
      p = api.promoModules(promoId).then(groupsOf)
      groupsCache.set(promoId, p)
      p.catch(() => groupsCache.delete(promoId))
    }
    p.then((groups) => alive && setState({ id: promoId, groups })).catch(() => {})
    return () => {
      alive = false
    }
  }, [promoId])
  return promoId != null && state?.id === promoId ? state.groups : null
}

/** Groupes regardés récemment (« Voir un autre groupe »), sur cet appareil. */
export interface RecentGroup {
  promo: number
  td: string
  tp: string | null
}
const RECENTS = 'sr:edt-recents'
export function readRecents(): RecentGroup[] {
  try {
    return JSON.parse(localStorage.getItem(RECENTS) ?? '[]') as RecentGroup[]
  } catch {
    return []
  }
}
export function pushRecent(g: RecentGroup) {
  const list = [g, ...readRecents().filter((x) => !(x.promo === g.promo && x.td === g.td && x.tp === g.tp))].slice(0, 4)
  try {
    localStorage.setItem(RECENTS, JSON.stringify(list))
  } catch {
    /* stockage indisponible */
  }
}

/** « Plus tard » à la première connexion : ne plus proposer le choix de formation au démarrage. */
export const formationLaterKey = (uid: string) => `sr:formation-later:${uid}`
