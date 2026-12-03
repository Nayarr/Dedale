import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Clock } from 'lucide-react'
import { api } from '../lib/api'
import { BUILDINGS, CLOSING, endOptions, floorShort } from '../lib/rooms'
import { MIN, addMin, atParis, dayKey, fmtDuration, fmtTime } from '../lib/time'
import type { LivePresence } from '../lib/types'
import { cancelAll, schedule } from '../lib/notify'
import { useNow } from '../state/hooks'
import { useSite } from '../state/site'
import { useSettings } from '../state/settings'
import { Avatars, Banner, Sheet, Shapes, StatusPill, useToast } from '../components/ui'
import { PendingPresenceCard, UpcomingReservations } from '../components/PresenceCards'

/** Écrans 15 (présence en cours) et 16 (prolonger). */
export function Presence() {
  const { myPresence, myReservations, data, roomsById, refresh, stale } = useSite()
  const now = useNow(15_000)
  const toast = useToast()
  const [extend, setExtend] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!myPresence)
    return (
      <main className="screen pad stack gap-16">
        <h1 className="t-title">Ma présence</h1>
        <div className="card t-muted">
          Aucune présence en cours. Choisis une salle libre et touche « J'y vais », ou réserve un créneau plus tard dans la semaine depuis la fiche d'une salle.
        </div>
        <UpcomingReservations items={myReservations} />
        <Link to="/salles" className="btn btn-primary block">
          Voir les salles libres
        </Link>
      </main>
    )

  const p = myPresence
  const room = roomsById.get(p.room_id)
  const status = data?.statuses.find((s) => s.room_id === p.room_id)
  const others = (data?.live ?? []).filter((x) => x.room_id === p.room_id && x.id !== p.id && x.mode === 'open')
  const start = new Date(p.checked_in_at ?? p.starts_at)
  const end = new Date(p.effective_end)
  const progress = Math.min(1, Math.max(0, (now.getTime() - start.getTime()) / (end.getTime() - start.getTime())))

  async function leave() {
    setBusy(true)
    try {
      await api.leave(p.id)
      cancelAll('presence:')
      await refresh()
      toast('Salle libérée. Merci !')
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="screen">
      <div className="pad">
        <h1 className="t-title">Ma présence</h1>
      </div>
      <div className="pad stack gap-16 mt-16">
        {!p.checked_in_at ? (
          <PendingPresenceCard p={p} />
        ) : (
          <section className="hero stack gap-8" aria-label="Présence en cours">
            <Shapes variant="presence" />
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="t-label" style={{ color: 'var(--color-accent-lime)' }}>
                Tu es ici depuis {fmtTime(p.checked_in_at)}
              </span>
              <StatusPill state={p.mode === 'dnd' ? 'dnd' : 'shared'} label={p.mode === 'dnd' ? 'Ne pas déranger' : 'Ouvert à tous'} />
            </div>
            <Link to={`/salle/${p.room_id}`} className="t-code-xl" style={{ textDecoration: 'none', color: 'inherit' }}>
              {p.room_id}
            </Link>
            <p style={{ margin: 0, opacity: 0.7 }}>
              {room ? `${BUILDINGS[room.building_id].name} · ${floorShort(room.floor)}` : ''}
              {p.group_size > 1 ? ` · groupe de ${p.group_size}` : ''}
              {p.note ? ` · « ${p.note} »` : ''}
            </p>
            <div className="row gap-12" style={{ background: 'rgb(255 255 255 / .1)', borderRadius: 16, padding: '12px 14px' }}>
              <Clock size={20} color="var(--color-accent-lime)" aria-hidden />
              <span>
                <span className="t-sub">Jusqu'à {fmtTime(end)}</span>
                <br />
                <span style={{ opacity: 0.7, fontSize: 13 }}>encore {fmtDuration(end.getTime() - now.getTime())}</span>
              </span>
            </div>
            <div style={{ height: 6, borderRadius: 3, background: 'rgb(255 255 255 / .15)' }} aria-hidden>
              <div style={{ width: `${progress * 100}%`, height: '100%', borderRadius: 3, background: 'var(--color-accent-lime)' }} />
            </div>
            <div className="row gap-8 mt-8">
              <button className="btn btn-secondary grow" disabled={busy || stale} onClick={() => setExtend(true)}>
                Prolonger
              </button>
              <button className="btn btn-danger grow" disabled={busy || stale} onClick={() => void leave()}>
                On part
              </button>
            </div>
          </section>
        )}

        {status?.free_until && (
          <Banner kind="info">
            Cours à {fmtTime(status.free_until)} dans cette salle : ta présence s'arrêtera au plus tard à {fmtTime(status.free_until)}.
          </Banner>
        )}

        {p.mode === 'open' && (
          <section className="card stack gap-8">
            <h2 className="t-sub" style={{ margin: 0 }}>
              Avec toi
            </h2>
            <div className="row gap-12">
              <Avatars names={others.map((o) => o.display_name)} extra={others.reduce((n, o) => n + o.group_size - 1, 0)} />
              <span className="t-caption">
                {others.length === 0
                  ? "Personne d'autre n'a rejoint pour l'instant."
                  : others.map((o) => `${o.display_name}${o.group_size > 1 ? ` (+${o.group_size - 1})` : ''}`).join(', ')}
              </span>
            </div>
          </section>
        )}
        <UpcomingReservations items={myReservations} title="Plus tard cette semaine" />
      </div>
      <ExtendSheet open={extend} onClose={() => setExtend(false)} p={p} limitClass={status?.free_until ?? null} />
      <PresenceReminders p={p} classStart={status?.free_until ?? null} />
    </main>
  )
}

function ExtendSheet({ open, onClose, p, limitClass }: { open: boolean; onClose: () => void; p: LivePresence; limitClass: string | null }) {
  const now = useNow()
  const { data, refresh } = useSite()
  const toast = useToast()
  const [choice, setChoice] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const nextGroup = (data?.live ?? [])
    .filter((x) => x.room_id === p.room_id && x.id !== p.id && new Date(x.starts_at) >= new Date(p.ends_at) && (p.mode === 'dnd' || x.mode === 'dnd'))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0]
  // pas au-delà de la fermeture de l'IUT
  const limits = [limitClass, nextGroup?.starts_at].filter(Boolean).map((d) => new Date(d!))
  limits.push(atParis(dayKey(p.starts_at), CLOSING))
  const limit = limits.length ? new Date(Math.min(...limits.map((d) => d.getTime()))) : null
  const options = endOptions(now, 120, limit).filter((o) => o.getTime() > new Date(p.ends_at).getTime() + MIN)
  const chosen = options.find((o) => o.getTime() === choice) ?? options[1] ?? options[0]

  async function confirm() {
    if (!chosen) return
    setBusy(true)
    setError(null)
    try {
      await api.extend(p.id, chosen)
      await refresh()
      toast(`Prolongé jusqu'à ${fmtTime(chosen)}.`)
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Prolonger jusqu'à…">
      <div className="stack gap-16">
        {options.length === 0 ? (
          <p className="help error">Impossible de prolonger : un cours, un autre groupe ou la fermeture de l'IUT ({CLOSING}) arrive juste après toi.</p>
        ) : (
          <div className="options" role="group" aria-label="Nouvelle heure de fin">
            {options.map((o) => (
              <button key={o.getTime()} className="option" aria-pressed={chosen?.getTime() === o.getTime()} onClick={() => setChoice(o.getTime())}>
                {fmtTime(o)}
              </button>
            ))}
          </div>
        )}
        <p className="help" style={{ margin: 0 }}>
          Au maximum 2 h à partir de maintenant, et pas après {CLOSING} (fermeture de l'IUT).
          {limitClass ? ` Un cours commence à ${fmtTime(limitClass)} : impossible d'aller au-delà.` : ''}
        </p>
        {nextGroup && (
          <Banner>
            Un autre groupe est prévu ici à {fmtTime(nextGroup.starts_at)}
            {nextGroup.mode === 'dnd' ? ' en mode « ne pas déranger »' : ''} : {fmtTime(nextGroup.starts_at)} est la limite.
          </Banner>
        )}
        {error && (
          <p className="help error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary block" disabled={busy || !chosen} onClick={() => void confirm()}>
          {chosen ? `Prolonger jusqu'à ${fmtTime(chosen)}` : 'Prolonger'}
        </button>
      </div>
    </Sheet>
  )
}

/** Rappels locaux (écran 18) : valider la présence, cours dans 10 min. */
function PresenceReminders({ p, classStart }: { p: LivePresence; classStart: string | null }) {
  const [settings] = useSettings()
  useEffect(() => {
    cancelAll('presence:')
    if (!settings.notifications) return
    if (!p.checked_in_at) {
      schedule(
        'presence:checkin',
        addMin(p.starts_at, 5),
        'Valide ta présence',
        `Tu as annoncé ${p.room_id} à ${fmtTime(p.starts_at)}. Touche « On y est » avant ${fmtTime(addMin(p.starts_at, 15))}, sinon la salle sera libérée.`,
      )
    }
    if (settings.classReminder && classStart && new Date(classStart).getTime() <= new Date(p.effective_end).getTime() + MIN) {
      schedule('presence:class', addMin(classStart, -10), 'Cours dans 10 min', `Un cours commence à ${fmtTime(classStart)} en ${p.room_id}. Ta présence se termine à ${fmtTime(classStart)}.`)
    }
    return () => cancelAll('presence:')
  }, [p.id, p.checked_in_at, p.starts_at, p.room_id, p.effective_end, classStart, settings.notifications, settings.classReminder])
  return null
}

