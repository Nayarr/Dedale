import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { api } from '../lib/api'
import type { Profile } from '../lib/types'

interface AuthState {
  ready: boolean
  session: Session | null
  profile: Profile | null
  /** le profil de la session a été demandé au moins une fois */
  profileLoaded: boolean
  setProfile: (p: Profile) => void
  reloadProfile: () => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    // Différé : l'événement arrive pendant que supabase-js enregistre encore la session.
    // Sans ça, les premières requêtes après la connexion partent sans le jeton (401).
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      setTimeout(() => setSession(s), 0)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const uid = session?.user.id
  // uid dont le profil a été demandé au moins une fois (réussi ou non)
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const reloadProfile = useCallback(async () => {
    if (!uid) return setProfile(null)
    try {
      setProfile(await api.profile(uid))
    } catch {
      /* hors ligne : on garde le profil connu */
    } finally {
      setLoadedFor(uid)
    }
  }, [uid])
  const profileLoaded = !!uid && loadedFor === uid

  useEffect(() => {
    void reloadProfile()
  }, [reloadProfile])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setProfile(null)
  }, [])

  return <Ctx.Provider value={{ ready, session, profile, profileLoaded, setProfile, reloadProfile, signOut }}>{children}</Ctx.Provider>
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth hors AuthProvider')
  return v
}
