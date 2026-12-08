import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bell, BellRing, Bug, Building2, CalendarDays, ChevronRight, Clock, Info, LogOut, Shield, SunMoon } from 'lucide-react'
import { api } from '../lib/api'
import { BUILDINGS, BUILDING_ORDER, initials } from '../lib/rooms'
import { dayKey, fmtDay, fmtTime } from '../lib/time'
import type { BuildingId, Presence } from '../lib/types'
import { askPermission, cancelAll, notificationsSupported } from '../lib/notify'
import { isSubscribed, pushSupported, subscribe, unsubscribe } from '../lib/push'
import { useAuth } from '../state/auth'
import { useFilters } from '../state/filters'
import { useSettings, type ThemePref } from '../state/settings'
import { useSite } from '../state/site'
import { usePromos } from '../state/edt'
import { DEPARTMENTS, groupCode, promoLabel } from '../lib/edt'
import { Sheet, useToast } from '../components/ui'
import { ScreenDebug } from '../components/ScreenDebug'

/** Écran 23 : profil et réglages. */
export function Me() {
  const { session, profile, signOut } = useAuth()
  const { myPresence } = useSite()
  const { setBuilding } = useFilters()
  const [settings, setSettings] = useSettings()
  const [last, setLast] = useState<Presence | null>(null)
  const [sheet, setSheet] = useState<null | 'privacy' | 'about'>(null)
  const navigate = useNavigate()
  const toast = useToast()

  useEffect(() => {
    if (session && !myPresence) api.myLastPresence(session.user.id).then(setLast).catch(() => {})
  }, [session, myPresence])

  const name = profile?.display_name ?? '…'
  const promos = usePromos()
  const promo = promos?.find((p) => p.id === profile?.promo_id)
  const formation = promo && profile?.group_td
    ? [`BUT ${DEPARTMENTS[promo.department_id]?.short ?? ''}`.trim(), promoLabel(promo.name).label, groupCode(profile.group_td, profile.group_tp)].join(' · ')
    : null

  // abonnement push de cet appareil aux changements de cours (null : pas encore lu)
  const [changes, setChanges] = useState<boolean | null>(null)
  const [changesBusy, setChangesBusy] = useState(false)
  useEffect(() => {
    isSubscribed().then(setChanges).catch(() => setChanges(false))
  }, [])

  async function toggleNotifications(on: boolean) {
    if (on && !(await askPermission())) {
      toast(notificationsSupported() ? 'Notifications refusées dans les réglages du navigateur.' : "Ton navigateur ne gère pas les notifications. Installe l'appli sur l'écran d'accueil.")
      return
    }
    if (!on) {
      cancelAll('')
      if (changes) void unsubscribe().then(() => setChanges(false))
    }
    setSettings({ notifications: on })
  }

  async function toggleChanges(on: boolean) {
    setChangesBusy(true)
    try {
      if (on) {
        if (!(await subscribe())) {
          toast("Disponible dans l'appli installée sur l'écran d'accueil.")
          return
        }
        setChanges(true)
        toast('Tu seras prévenu si un de tes cours change.')
      } else {
        await unsubscribe()
        setChanges(false)
      }
    } catch {
      toast("Impossible d'activer les notifications pour le moment.")
    } finally {
      setChangesBusy(false)
    }
  }

  return (
    <main className="screen">
      <div className="pad">
        <h1 className="t-title">Moi</h1>
      </div>
      <div className="pad stack gap-16 mt-16">
        <ScreenDebug />
        <section className="card row gap-12">
          <span className="avatar lg">{initials(name)}</span>
          <span className="grow">
            <span className="t-sub">{name}</span>
            <br />
            <span className="t-caption">Compte UPEC vérifié · nom tiré de ton adresse</span>
          </span>
        </section>

        <div className="list-card">
        <Link to="/edt/formation" className="list-item">
          <CalendarDays size={20} aria-hidden />
          <span className="grow">
            <span className="t-strong">Ma formation</span>
            <br />
            <span className="t-caption">{formation ?? 'Pas encore choisie : choisis-la pour voir ton emploi du temps'}</span>
          </span>
          <ChevronRight size={18} aria-hidden />
        </Link>
        <Link to="/presence" className="list-item">
          <Clock size={20} aria-hidden />
          <span className="grow">
            <span className="t-strong">{myPresence ? `Présence en ${myPresence.room_id}` : 'Aucune présence en cours'}</span>
            <br />
            <span className="t-caption">
              {myPresence
                ? `jusqu'à ${fmtTime(myPresence.effective_end)}`
                : last
                  ? `Dernière : ${last.room_id}, ${dayLabel(last.starts_at)} ${fmtTime(last.starts_at)}${
                      last.end_reason === 'cancelled' ? ' (annulée)' : ` → ${fmtTime(last.ended_at ?? last.ends_at)}`
                    }`
                  : 'Pas encore de présence'}
            </span>
          </span>
          <ChevronRight size={20} aria-hidden />
        </Link>
        </div>

        <h2 className="t-h2 section-title" style={{ marginBottom: 0 }}>
          Réglages
        </h2>
        <div className="list-card">
          <div className="list-item theme-item">
            <SunMoon size={20} aria-hidden />
            <span className="grow" id="theme-label">
              Apparence
            </span>
            <div className="segmented theme-seg" role="radiogroup" aria-labelledby="theme-label">
              {THEMES.map(({ v, l }) => (
                <button key={v} role="radio" aria-checked={settings.theme === v} aria-pressed={settings.theme === v} onClick={() => setSettings({ theme: v })}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <label className="list-item">
            <Bell size={20} aria-hidden />
            <span className="grow">Notifications</span>
            <input type="checkbox" role="switch" className="switch" checked={settings.notifications} onChange={(e) => void toggleNotifications(e.target.checked)} />
          </label>
          <label className="list-item">
            <Clock size={20} aria-hidden />
            <span className="grow">Me prévenir 10 min avant un cours</span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              disabled={!settings.notifications}
              checked={settings.classReminder}
              onChange={(e) => setSettings({ classReminder: e.target.checked })}
            />
          </label>
          {pushSupported() && (
            <label className="list-item">
              <BellRing size={20} aria-hidden />
              <span className="grow">
                Me prévenir si un cours change
                <br />
                <span className="t-caption">{profile?.group_td ? 'Salle, horaire, annulation, même appli fermée' : 'Choisis ta formation pour en profiter'}</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="switch"
                disabled={!settings.notifications || !profile?.group_td || changes === null || changesBusy}
                checked={!!changes}
                onChange={(e) => void toggleChanges(e.target.checked)}
              />
            </label>
          )}
          <label className="list-item">
            <Building2 size={20} aria-hidden />
            <span className="grow">Bâtiment par défaut</span>
            <select
              value={settings.defaultBuilding ?? ''}
              onChange={(e) => {
                const b = (e.target.value || null) as BuildingId | null
                setSettings({ defaultBuilding: b })
                setBuilding(b)
              }}
              style={{ border: 0, background: 'none', fontWeight: 600, textAlign: 'right' }}
            >
              <option value="">Tous</option>
              {BUILDING_ORDER.map((b) => (
                <option key={b} value={b}>
                  {BUILDINGS[b].short}
                </option>
              ))}
            </select>
          </label>
          <button className="list-item" onClick={() => setSheet('privacy')}>
            <Shield size={20} aria-hidden />
            <span className="grow">Données et confidentialité</span>
            <ChevronRight size={20} aria-hidden />
          </button>
          <button className="list-item" onClick={() => setSheet('about')}>
            <Info size={20} aria-hidden />
            <span className="grow">À propos · source des emplois du temps</span>
            <ChevronRight size={20} aria-hidden />
          </button>
          <Link to="/moi/bug" className="list-item">
            <Bug size={20} aria-hidden />
            <span className="grow">Signaler un bug</span>
            <ChevronRight size={20} aria-hidden />
          </Link>
        </div>

        <button
          className="btn btn-text"
          style={{ color: 'var(--color-error-text)', justifyContent: 'flex-start', paddingLeft: 4 }}
          onClick={async () => {
            await signOut()
            navigate('/', { replace: true })
          }}
        >
          <LogOut size={20} aria-hidden /> Se déconnecter
        </button>
      </div>

      <Sheet open={sheet === 'privacy'} onClose={() => setSheet(null)} title="Données et confidentialité">
        <div className="stack gap-12">
          <p style={{ margin: 0 }}>Ce que voient les autres étudiants : ton prénom et l'initiale de ton nom, la salle, l'horaire, la taille du groupe et ta note.</p>
          <p style={{ margin: 0 }}>Ton adresse e-mail sert uniquement à te connecter. Elle n'est jamais affichée.</p>
          <p style={{ margin: 0 }}>Les signalements sont visibles 1 h, sans ton nom.</p>
        </div>
      </Sheet>
      <Sheet open={sheet === 'about'} onClose={() => setSheet(null)} title="À propos">
        <div className="stack gap-12">
          <p style={{ margin: 0 }}>
            Les cours viennent des emplois du temps publics Formadep360 de l'IUT (Info, R&amp;T, Chimie, GEA), mis à jour plusieurs fois par jour.
          </p>
          <p style={{ margin: 0 }}>En période de blocus ou d'examens, ils peuvent ne pas refléter la réalité : fie-toi aussi aux signalements.</p>
          <p className="t-caption" style={{ margin: 0 }}>
            Dédale · site de Vitry, 122 rue Paul Armangot.
          </p>
        </div>
      </Sheet>
    </main>
  )
}

const THEMES: { v: ThemePref; l: string }[] = [
  { v: 'system', l: 'Auto' },
  { v: 'light', l: 'Clair' },
  { v: 'dark', l: 'Sombre' },
]

function dayLabel(d: string): string {
  const today = dayKey(new Date())
  const yesterday = dayKey(new Date(Date.now() - 86_400_000))
  const k = dayKey(d)
  return k === today ? "aujourd'hui" : k === yesterday ? 'hier' : fmtDay(d)
}
