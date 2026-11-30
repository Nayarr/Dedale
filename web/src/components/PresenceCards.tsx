import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import type { LivePresence } from '../lib/types'
import { api } from '../lib/api'
import { addMin, fmtLongDay, fmtTime } from '../lib/time'
import { StatusPill, useToast } from './ui'
import { useSite } from '../state/site'

export const modeLabel = (p: Pick<LivePresence, 'mode' | 'group_size'>) =>
  p.mode === 'dnd' ? 'Ne pas déranger' : p.group_size > 1 ? `Ouvert · ${p.group_size} pers.` : 'Ouvert à tous'

/** Écran 14 : présence annoncée, à valider sur place. */
export function PendingPresenceCard({ p }: { p: LivePresence }) {
  const { refresh } = useSite()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const deadline = addMin(p.starts_at, 15)

  async function act(fn: () => Promise<unknown>, done: string) {
    setBusy(true)
    try {
      await fn()
      toast(done)
      await refresh()
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card stack gap-8" style={{ boxShadow: 'inset 0 0 0 2px var(--color-state-shared)', borderRadius: 28 }} aria-label="Présence à valider">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="t-label" style={{ color: 'var(--color-state-shared)' }}>
          À valider sur place
        </span>
        <StatusPill state={p.mode === 'dnd' ? 'dnd' : 'shared'} label={modeLabel(p)} />
      </div>
      <Link to={`/salle/${p.room_id}`} className="t-title" style={{ textDecoration: 'none' }}>
        {p.room_id}
      </Link>
      <p className="t-muted" style={{ margin: 0 }}>
        Annoncée pour {fmtTime(p.starts_at)} → {fmtTime(p.ends_at)}. Valide « On y est » avant {fmtTime(deadline)}, sinon la salle est libérée pour les autres.
      </p>
      <div className="row gap-8 mt-8">
        <button className="btn btn-primary grow" disabled={busy} onClick={() => act(() => api.checkIn(p.id), 'Présence validée. Bon travail !')}>
          On y est
        </button>
        <button className="btn btn-secondary grow" disabled={busy} onClick={() => act(() => api.leave(p.id), 'Présence annulée.')}>
          Annuler
        </button>
      </div>
    </section>
  )
}

/** Mes réservations plus tard dans la semaine, avec annulation. */
export function UpcomingReservations({ items, title = 'Mes réservations à venir' }: { items: LivePresence[]; title?: string }) {
  const { refresh } = useSite()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  if (!items.length) return null

  async function cancel(p: LivePresence) {
    setBusy(p.id)
    try {
      await api.leave(p.id)
      toast(`Réservation ${p.room_id} annulée.`)
      await refresh()
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="stack gap-8" aria-label={title}>
      <h2 className="t-h2">{title}</h2>
      <ul className="list-card">
        {items.map((p) => (
          <li key={p.id} className="list-item row gap-12">
            <span className="grow">
              <Link to={`/salle/${p.room_id}`} className="t-code" style={{ textDecoration: 'none' }}>
                {p.room_id}
              </Link>
              <br />
              <span className="t-caption">
                {capitalize(fmtLongDay(p.starts_at))} · {fmtTime(p.starts_at)} → {fmtTime(p.ends_at)} · {modeLabel(p)}
              </span>
            </span>
            <button className="btn btn-secondary btn-sm" disabled={busy === p.id} onClick={() => void cancel(p)}>
              Annuler
            </button>
          </li>
        ))}
      </ul>
      <p className="help" style={{ margin: 0 }}>
        Le jour J, valide « On y est » sur place dans les 15 min après l'heure prévue, sinon la salle est libérée.
      </p>
    </section>
  )
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Rappel compact d'une présence en cours (accueil). */
export function CurrentPresenceLink({ p }: { p: LivePresence }) {
  return (
    <Link to="/presence" className="hero row gap-12" style={{ textDecoration: 'none', padding: '14px 18px', borderRadius: 22 }}>
      <span className="grow">
        <span className="t-label" style={{ color: 'var(--color-accent-lime)' }}>
          Tu es ici
        </span>
        <br />
        <span className="t-code">{p.room_id}</span> <span style={{ opacity: 0.75 }}>· jusqu'à {fmtTime(p.effective_end)}</span>
      </span>
      <ChevronRight size={22} aria-hidden />
    </Link>
  )
}
