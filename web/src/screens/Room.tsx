import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { BellRing, CalendarPlus, ChevronLeft, Minus, Plus, Users, VolumeX } from 'lucide-react'
import { api } from '../lib/api'
import { BREAK_MIN, BUILDINGS, buildDayPlan, CLOSING, endOptions, floorLong, OPENING, STATE_LABEL } from '../lib/rooms'
import { MIN, addMin, atParis, dayKey, fmtAgo, fmtDay, fmtTime, reservableDays } from '../lib/time'
import type { ClassRow, LivePresence, PresenceMode, RoomState, RoomStatus } from '../lib/types'
import { askPermission, schedule } from '../lib/notify'
import { useNow } from '../state/hooks'
import { useSite } from '../state/site'
import { useSettings } from '../state/settings'
import { useFilters } from '../state/filters'
import { Avatars, Banner, DayPlan, Sheet, Shapes, StatusPill, useToast } from '../components/ui'

/** Écrans 09 (libre), 10 (partagée), 11 (ne pas déranger), 12 (cours), + feuilles 13 (J'y vais) et 17 (signaler). */
export function Room() {
  const { id = '' } = useParams()
  const now = useNow()
  const navigate = useNavigate()
  const toast = useToast()
  const [settings, setSettings] = useSettings()
  const { data, roomsById, myPresence, stale } = useSite()
  const room = roomsById.get(id)
  const status = data?.statuses.find((s) => s.room_id === id)
  const [mode, setMode] = useState<PresenceMode>('open')
  const [go, setGo] = useState<null | 'now' | 'later'>(null)
  const [report, setReport] = useState<null | 'occupied' | 'empty'>(null)

  const here = useMemo(() => (data?.live ?? []).filter((p) => p.room_id === id), [data, id])
  // salle à cloison mobile : un cours dans la salle entière ou dans une de ses parties compte aussi
  const family = useMemo(() => {
    const parent = room?.part_of ?? null
    return new Set((data?.rooms ?? []).filter((r) => r.id === id || r.part_of === id || r.id === parent).map((r) => r.id))
  }, [data, id, room])
  const plan = useMemo(
    () => (data ? buildDayPlan(data.day, data.classes.filter((c) => c.room_id !== null && family.has(c.room_id)), here, now) : []),
    [data, family, here, now],
  )

  if (!data) return <main className="screen pad">Chargement…</main>
  if (!room || !status)
    return (
      <main className="screen pad stack gap-16">
        <BackLink />
        <h1 className="t-title">Salle introuvable</h1>
        <Link to="/salles" className="btn btn-primary">
          Voir les salles libres
        </Link>
      </main>
    )

  const state = status.status
  const openNow = here.filter((p) => p.mode === 'open' && new Date(p.starts_at) <= now)
  const dndNow = here.filter((p) => p.mode === 'dnd' && new Date(p.starts_at) <= now)
  const report0 = data.reports.filter((r) => r.room_id === id && r.kind === 'occupied').sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  const mine = myPresence?.room_id === id ? myPresence : null
  const busyElsewhere = myPresence && !mine ? myPresence : null
  const canGo = room.bookable && (state === 'free' || state === 'shared') && !myPresence && !stale

  async function remind(at: string) {
    if (!(await askPermission())) return toast('Autorise les notifications pour recevoir le rappel.')
    if (!settings.notifications) setSettings({ notifications: true })
    schedule(`free:${id}`, new Date(at), `${id} est libre`, `Le cours est terminé, la salle est libre${status?.free_until ? ` jusqu'à ${fmtTime(status.free_until)}` : ''}.`)
    toast(`On te prévient à ${fmtTime(at)}.`)
  }

  return (
    <main className="screen room-hero-wrap">
      <BackLink />
      <div className="pad mt-8">
        <RoomHero roomId={id} status={status} />
      </div>

      <div className="pad stack gap-16 mt-16">
        {state === 'dnd' && dndNow[0] && (
          <Banner>
            Un groupe de {status.people} a demandé à ne pas être dérangé jusqu'à {fmtTime(status.dnd_until!)}
            {dndNow[0].note ? ` (« ${dndNow[0].note} »)` : ''}.
          </Banner>
        )}
        {state === 'occupied' && (
          <Banner>
            Signalée occupée {report0 ? fmtAgo(report0.created_at, now) : ''}
            {report0?.note ? ` (« ${report0.note} »)` : ''} par des personnes sans l'appli.
          </Banner>
        )}
        {mine && (
          <Link to="/presence" className="banner info" style={{ textDecoration: 'none' }}>
            Ta présence ici : jusqu'à {fmtTime(mine.effective_end)} · voir
          </Link>
        )}

        <section>
          <h2 className="t-h2" style={{ marginBottom: 12 }}>
            Aujourd'hui
          </h2>
          <DayPlan segments={plan} />
        </section>

        {state === 'shared' && openNow.length > 0 && <Group presences={openNow} />}
        {state === 'free' && here.length === 0 && (
          <p className="row gap-8 t-caption" style={{ margin: 0 }}>
            <Users size={18} aria-hidden /> Personne n'a annoncé de présence pour l'instant.
          </p>
        )}
        {!room.bookable && room.part_of && (
          <Banner kind="info">
            Salle à cloison mobile : elle se réserve en entier avec sa voisine.{' '}
            <Link to={`/salle/${room.part_of}`}>Réserver {roomsById.get(room.part_of)?.label ?? room.part_of}</Link>
          </Banner>
        )}
        {!room.bookable && !room.part_of && <Banner kind="info">Salle spécialisée (labo, TP) : pas de présence possible dans l'appli.</Banner>}
        {state === 'class' && (
          <p className="t-muted" style={{ margin: 0 }}>
            Un cours a lieu dans cette salle. Elle sera libre à {fmtTime(status.class_ends_at!)}.
          </p>
        )}
      </div>

      <div className="pad stack gap-12 mt-24">
        {(state === 'free' || state === 'shared') && room.bookable && (
          <>
            {state === 'free' && (
              <div className="segmented" role="group" aria-label="Mode de présence">
                <button aria-pressed={mode === 'open'} onClick={() => setMode('open')}>
                  <Users size={18} aria-hidden /> Ouvert à tous
                </button>
                <button aria-pressed={mode === 'dnd'} onClick={() => setMode('dnd')}>
                  <VolumeX size={18} aria-hidden /> Ne pas déranger
                </button>
              </div>
            )}
            {state === 'shared' && <Banner kind="info">Le groupe est en mode ouvert : tu peux le rejoindre.</Banner>}
            <button className="btn btn-primary block" disabled={!canGo} onClick={() => setGo('now')}>
              {state === 'shared' ? 'Rejoindre' : "J'y vais"}
              {status.free_until ? ` · jusqu'à ${fmtTime(defaultEnd(now, status.free_until))}` : ''}
            </button>
            {busyElsewhere && <p className="help">Tu es déjà en {busyElsewhere.room_id} en ce moment. Tu peux quand même réserver un autre créneau.</p>}
            <button className="btn btn-text" disabled={stale} onClick={() => setReport('occupied')}>
              Signaler : salle occupée
            </button>
          </>
        )}
        {(state === 'dnd' || state === 'occupied') && (
          <>
            <Link to="/salles" className="btn btn-secondary block">
              Voir d'autres salles libres
            </Link>
            {state === 'dnd' && (
              <>
                <p className="t-caption" style={{ textAlign: 'center', margin: '4px 0 0' }}>
                  Tu es devant et la salle est vide ?
                </p>
                <button className="btn btn-danger block" disabled={stale} onClick={() => setReport('empty')}>
                  Signaler : personne ici
                </button>
              </>
            )}
          </>
        )}
        {state === 'class' && (
          <>
            <button className="btn btn-secondary block" onClick={() => void remind(status.class_ends_at!)}>
              <BellRing size={18} aria-hidden /> Me prévenir à {fmtTime(status.class_ends_at!)}
            </button>
            <Link to="/salles" className="btn btn-text">
              Voir les salles libres maintenant
            </Link>
          </>
        )}
        {room.bookable && (
          <button className="btn btn-secondary block" disabled={stale} onClick={() => setGo('later')}>
            <CalendarPlus size={18} aria-hidden /> Réserver un créneau cette semaine
          </button>
        )}
      </div>

      <GoSheet
        open={go !== null}
        later={go === 'later'}
        onClose={() => setGo(null)}
        roomId={id}
        familyIds={[...family]}
        presences={here}
        initialMode={state === 'shared' && go === 'now' ? 'open' : mode}
        onDone={() => navigate('/presence')}
      />
      <ReportSheet open={report !== null} initial={report ?? 'occupied'} onClose={() => setReport(null)} roomId={id} />
    </main>
  )
}

function BackLink() {
  const navigate = useNavigate()
  return (
    <div>
      <button className="back" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/salles'))}>
        <ChevronLeft size={22} aria-hidden /> Salles
      </button>
    </div>
  )
}

export function heroPill(s: RoomStatus): { state: RoomState; label: string } {
  switch (s.status) {
    case 'free':
      return { state: 'free', label: s.free_until ? `Libre jusqu'à ${fmtTime(s.free_until)}` : 'Libre toute la journée' }
    case 'shared':
      return { state: 'shared', label: `${s.people} personne${s.people > 1 ? 's' : ''}` }
    case 'dnd':
      return { state: 'dnd', label: `Ne pas déranger · ${fmtTime(s.dnd_until!)}` }
    case 'class':
      return { state: 'class', label: `Cours jusqu'à ${fmtTime(s.class_ends_at!)}` }
    case 'occupied':
      return { state: 'occupied', label: STATE_LABEL.occupied }
  }
}

export function RoomHero({ roomId, status }: { roomId: string; status: RoomStatus }) {
  const b = BUILDINGS[status.building_id]
  const pill = heroPill(status)
  return (
    <section
      className={`hero room-hero ${b.cls}`}
      style={status.building_id === 'CHIMIE' ? ({ '--sq': 'var(--color-building-gea)' } as React.CSSProperties) : undefined}
    >
      <Shapes variant="room" />
      <h1 className="t-code-xl">{roomId}</h1>
      <p className="sub" style={{ margin: '6px 0 12px' }}>
        {b.name}{status.floor == null ? '' : ` · ${floorLong(status.floor)}`}
      </p>
      <div className="row gap-8" style={{ flexWrap: 'wrap' }}>
        <StatusPill state={pill.state} label={pill.label} />
        {status.status === 'shared' && status.free_until && <StatusPill state="free" label={`Libre jusqu'à ${fmtTime(status.free_until)}`} />}
      </div>
    </section>
  )
}

function Group({ presences }: { presences: LivePresence[] }) {
  const names = presences.map((p) => p.display_name)
  const total = presences.reduce((n, p) => n + p.group_size, 0)
  const end = presences.reduce((m, p) => (p.effective_end > m ? p.effective_end : m), presences[0].effective_end)
  const note = presences.find((p) => p.note)?.note
  const others = total - 1
  return (
    <div className="row gap-12">
      <Avatars names={names} extra={total - names.length} />
      <span className="t-caption">
        {names[0]}
        {others > 0 ? ` et ${others} autre${others > 1 ? 's' : ''}` : ''}
        {note ? ` · « ${note} »` : ''} · jusqu'à {fmtTime(end)}
      </span>
    </div>
  )
}

/** Fin proposée par défaut : 1 h 30, sans dépasser le prochain cours. */
function defaultEnd(now: Date, freeUntil: string | null): Date {
  const opts = endOptions(now, 120, freeUntil ? new Date(freeUntil) : null)
  return opts[Math.min(2, opts.length - 1)] ?? now
}

function GoSheet(props: {
  open: boolean
  onClose: () => void
  roomId: string
  /** la salle et sa famille (salle à cloison mobile) : leurs cours comptent tous */
  familyIds: string[]
  presences: LivePresence[]
  initialMode: PresenceMode
  /** ouverte depuis « Réserver un créneau » : jour et heure à choisir */
  later: boolean
  onDone: () => void
}) {
  const { open, onClose, roomId, familyIds, presences, initialMode, later, onDone } = props
  const now = useNow()
  const toast = useToast()
  const { refresh, myPresence, myReservations } = useSite()
  const { slot } = useFilters()
  const days = reservableDays(now)
  const today = dayKey(now)
  const [mode, setMode] = useState<PresenceMode>(initialMode)
  const [day, setDay] = useState(today)
  // aujourd'hui : décalage en minutes (0 = maintenant) ; null = heure choisie (fromTime)
  const [offset, setOffset] = useState<number | null>(0)
  const [fromTime, setFromTime] = useState('10:00')
  // heure de départ choisie (« HH:MM ») ; null = proposée automatiquement
  const [endTime, setEndTime] = useState<string | null>(null)
  const [size, setSize] = useState(1)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [classes, setClasses] = useState<ClassRow[] | null>(null)
  const [lastOpen, setLastOpen] = useState(false)
  if (open !== lastOpen) {
    setLastOpen(open)
    if (open) {
      setMode(initialMode)
      setEndTime(null)
      setError(null)
      if (later) {
        // créneau cherché avec « Plus tard » s'il tombe dans la semaine, sinon demain (ou aujourd'hui) à 10 h
        const fromSlot = slot.mode === 'later' && days.includes(slot.day)
        setDay(fromSlot ? slot.day : (days.find((d) => d !== today) ?? today))
        setFromTime(fromSlot ? slot.from : '10:00')
        setOffset(null)
      } else {
        setDay(today)
        setOffset(0)
      }
    }
  }

  // cours de la salle le jour choisi (aujourd'hui compris : le planning peut avoir changé)
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setClasses(null)
    api
      .dayClasses(day, familyIds.length ? familyIds : roomId)
      .then((c) => !cancelled && setClasses(c.filter((x) => !x.cancelled)))
      .catch(() => !cancelled && setClasses([]))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, day, roomId, familyIds.join()])

  const isToday = day === today
  const start =
    isToday && offset !== null
      ? offset
        ? new Date(Math.ceil(addMin(now, offset).getTime() / 300_000) * 300_000)
        : now
      : atParis(day, fromTime)
  const past = start.getTime() < now.getTime() - 60_000
  // cours de la salle, chaque cours prolongé par la pause courte qui le suit (elle n'est pas libre)
  const blocks = (classes ?? [])
    .map((c) => ({ c, s: new Date(c.starts_at), e: new Date(c.ends_at) }))
    .sort((x, y) => x.s.getTime() - y.s.getTime())
  for (let i = 0; i < blocks.length - 1; i++) {
    const gap = blocks[i + 1].s.getTime() - blocks[i].e.getTime()
    if (gap > 0 && gap <= BREAK_MIN * MIN) blocks[i].e = blocks[i + 1].s
  }
  const during = blocks.find((x) => x.s <= start && x.e > start)
  // limite : prochain cours dans la salle ou prochain groupe « ne pas déranger », sinon la fermeture
  const nextClass = blocks.map((x) => x.s).filter((d) => d > start)
  const nextDnd = presences.filter((p) => p.mode === 'dnd' && new Date(p.starts_at) > start).map((p) => new Date(p.starts_at))
  const limits = [...nextClass, ...nextDnd]
  const limit = limits.length ? new Date(Math.min(...limits.map((d) => d.getTime()))) : null
  const opening = atParis(day, OPENING)
  const closing = atParis(day, CLOSING)
  const endCap = limit && limit < closing ? limit : closing
  const suggested = (() => {
    const t = new Date(Math.ceil(addMin(start, 90).getTime() / (30 * MIN)) * 30 * MIN)
    return t > endCap ? endCap : t
  })()
  const endAt = endTime ? atParis(day, endTime) : suggested
  const overlaps = (s0: string, e0: string) => new Date(s0) < endAt && new Date(e0) > start
  const someoneThere = presences.some((p) => overlaps(p.starts_at, p.effective_end))
  const dndThere = presences.find((p) => p.mode === 'dnd' && overlaps(p.starts_at, p.effective_end))
  const mine = [myPresence, ...myReservations].find((p) => p && overlaps(p.starts_at, p.effective_end))
  const inBreak = during ? start >= new Date(during.c.ends_at) : false
  let problem: string | null = null
  if (classes !== null) {
    if (past) problem = 'Cette heure est déjà passée.'
    else if (start < opening) problem = `L'IUT ouvre à ${OPENING} : arrivée à partir de ${OPENING}.`
    else if (start >= closing) problem = `L'IUT ferme à ${CLOSING} : plus de réservation après.`
    else if (during && inBreak) problem = `Pause entre deux cours (${fmtTime(during.c.ends_at)} – ${fmtTime(during.e)}) : la salle n'est pas libre.`
    else if (during) problem = `Cours dans cette salle de ${fmtTime(during.c.starts_at)} à ${fmtTime(during.c.ends_at)}.`
    else if (endAt <= start) problem = "L'heure de départ doit être après l'heure d'arrivée."
    else if (endAt > endCap)
      problem =
        limit && limit <= closing
          ? `${nextDnd.some((d) => d.getTime() === limit.getTime()) ? 'Un groupe « ne pas déranger » arrive' : 'Un cours commence'} à ${fmtTime(limit)} : départ au plus tard à ${fmtTime(limit)}.`
          : `L'IUT ferme à ${CLOSING} : départ au plus tard à ${CLOSING}.`
    else if (endAt.getTime() - start.getTime() < 15 * MIN) problem = 'Il faut rester au moins 15 minutes.'
    else if (dndThere) problem = 'Un groupe a demandé à ne pas être dérangé sur ce créneau.'
    else if (mode === 'dnd' && someoneThere) problem = 'Déjà du monde prévu sur ce créneau : « ne pas déranger » impossible.'
    else if (mine) problem = mine.room_id === roomId ? 'Tu as déjà une réservation dans cette salle sur ce créneau.' : `Tu as déjà une présence sur ce créneau, en ${mine.room_id}.`
  }
  const chosen = classes !== null && !problem ? endAt : null
  const later_ = start.getTime() - now.getTime() > 5 * 60_000

  async function confirm() {
    if (!chosen) return
    setBusy(true)
    setError(null)
    try {
      await api.startPresence({ roomId, mode, endsAt: chosen, startsAt: later_ ? start : undefined, groupSize: size, note })
      await refresh()
      toast(
        later_
          ? `C'est réservé : ${roomId} ${isToday ? '' : dayLabel(day, today) === 'demain' ? 'demain ' : `le ${dayLabel(day, today).toLowerCase()} `}à ${fmtTime(start)}. Valide « On y est » en arrivant.`
          : `Tu es en ${roomId} jusqu'à ${fmtTime(chosen)}.`,
      )
      onClose()
      onDone()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={later ? `Réserver ${roomId}` : `J'y vais en ${roomId}`}>
      <div className="stack gap-16">
        <div className="segmented" role="group" aria-label="Mode">
          <button aria-pressed={mode === 'open'} onClick={() => setMode('open')}>
            <Users size={18} aria-hidden /> Ouvert à tous
          </button>
          <button aria-pressed={mode === 'dnd'} disabled={someoneThere} onClick={() => setMode('dnd')} title={someoneThere ? 'Déjà du monde : impossible' : undefined}>
            <VolumeX size={18} aria-hidden /> Ne pas déranger
          </button>
        </div>
        <div className="stack gap-8">
          <span className="t-strong">Jour</span>
          <div className="options" role="group" aria-label="Jour">
            {days.map((d) => (
              <button
                key={d}
                className="option"
                aria-pressed={day === d}
                onClick={() => {
                  setDay(d)
                  setEndTime(null)
                  if (d !== today) setOffset(null)
                }}
              >
                {d === today ? 'Auj.' : cap(dayLabel(d, today))}
              </button>
            ))}
          </div>
          {days.length < 5 && <span className="help">Réservation possible jusqu'à la fin de la semaine.</span>}
        </div>
        <div className="stack gap-8">
          <span className="t-strong">J'arrive</span>
          {isToday && (
            <div className="options" role="group" aria-label="Heure d'arrivée">
              {[0, 15, 30, 60].map((m) => (
                <button
                  key={m}
                  className="option"
                  aria-pressed={offset === m}
                  onClick={() => {
                    setOffset(m)
                    setEndTime(null)
                  }}
                >
                  {m === 0 ? 'Maintenant' : m === 60 ? 'Dans 1 h' : `Dans ${m} min`}
                </button>
              ))}
              <button className="option" aria-pressed={offset === null} onClick={() => setOffset(null)}>
                Autre heure
              </button>
            </div>
          )}
          {(!isToday || offset === null) && (
            <label className="field">
              <span className="input">
                <input
                  type="time"
                  step={900}
                  min={OPENING}
                  max={CLOSING}
                  aria-label="Heure d'arrivée"
                  value={fromTime}
                  onChange={(e) => {
                    setFromTime(e.target.value)
                    setEndTime(null)
                  }}
                />
              </span>
            </label>
          )}
          {later_ && !during && !past && (
            <span className="help">Valide « On y est » sur place dans les 15 min après {fmtTime(start)}, sinon la salle est libérée.</span>
          )}
        </div>
        <div className="stack gap-8">
          <span className="t-strong">Je pars</span>
          <label className="field">
            <span className={`input ${problem ? 'is-invalid' : ''}`}>
              <input
                type="time"
                step={300}
                min={fmtTime(start)}
                max={fmtTime(endCap)}
                aria-label="Heure de départ"
                aria-invalid={!!problem}
                value={endTime ?? fmtTime(suggested)}
                onChange={(e) => setEndTime(e.target.value || null)}
              />
            </span>
          </label>
          {classes === null ? (
            <p className="help">Vérification du planning…</p>
          ) : problem ? (
            <p className="help error" role="alert">
              {problem}
            </p>
          ) : (
            <span className="help">
              {limit && limit <= closing ? `Libre jusqu'à ${fmtTime(limit)}` : `Libre jusqu'à la fermeture (${CLOSING})`} · prolongeable sur place.
            </span>
          )}
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="t-strong">Combien êtes-vous ?</span>
          <span className="stepper">
            <button className="icon-btn" aria-label="Moins" disabled={size <= 1} onClick={() => setSize((s) => s - 1)}>
              <Minus size={18} />
            </button>
            <output aria-live="polite">{size}</output>
            <button className="icon-btn" aria-label="Plus" disabled={size >= 50} onClick={() => setSize((s) => s + 1)}>
              <Plus size={18} />
            </button>
          </span>
        </div>
        <label className="field">
          <span className="t-strong">Note (facultatif)</span>
          <span className="input">
            <input value={note} maxLength={140} placeholder="Révisions R3.04" onChange={(e) => setNote(e.target.value)} />
          </span>
          <span className="help">Visible par les autres · 140 caractères max.</span>
        </label>
        {error && (
          <p className="help error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary block" disabled={busy || !chosen || classes === null} onClick={() => void confirm()}>
          Confirmer · {roomId}
          {chosen ? (later_ ? ` ${isToday ? '' : `${dayLabel(day, today)} `}${fmtTime(start)} → ${fmtTime(chosen)}` : ` jusqu'à ${fmtTime(chosen)}`) : ''}
        </button>
      </div>
    </Sheet>
  )
}

/** « Ven. 4 » (ou « demain »). */
function dayLabel(day: string, today: string): string {
  const tomorrow = dayKey(addMin(atParis(today, '12:00'), 24 * 60))
  if (day === tomorrow) return 'demain'
  const s = fmtDay(atParis(day, '12:00')).replace(/\s\S+$/, '')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
function ReportSheet({ open, onClose, roomId, initial }: { open: boolean; onClose: () => void; roomId: string; initial: 'occupied' | 'empty' }) {
  const [kind, setKind] = useState<'occupied' | 'empty'>(initial)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { refresh } = useSite()
  const toast = useToast()
  const [lastOpen, setLastOpen] = useState(false)
  if (open !== lastOpen) {
    setLastOpen(open)
    if (open) {
      setKind(initial)
      setError(null)
    }
  }

  async function send() {
    setBusy(true)
    setError(null)
    try {
      await api.report(roomId, kind, note)
      await refresh()
      toast(kind === 'occupied' ? `${roomId} est marquée occupée pendant 1 h. Merci !` : 'Merci, la salle est de nouveau libre.')
      setNote('')
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Que se passe-t-il ?">
      <div className="stack gap-12">
        <label className="choice">
          <input type="radio" name="kind" checked={kind === 'occupied'} onChange={() => setKind('occupied')} />
          <span>
            <span className="t-strong">Il y a du monde</span>
            <br />
            <span className="t-caption">Des gens sans l'appli occupent la salle. Elle sera marquée occupée pendant 1 h.</span>
          </span>
        </label>
        <label className="choice">
          <input type="radio" name="kind" checked={kind === 'empty'} onChange={() => setKind('empty')} />
          <span>
            <span className="t-strong">Personne ici</span>
            <br />
            <span className="t-caption">La salle est vide alors qu'une présence est annoncée : la présence « ne pas déranger » sera annulée.</span>
          </span>
        </label>
        <label className="field mt-8">
          <span className="t-strong">Précision (facultatif)</span>
          <span className="input">
            <input value={note} maxLength={140} placeholder="Un groupe de L3 en réunion" onChange={(e) => setNote(e.target.value)} />
          </span>
          <span className="help">Visible par les autres pendant 1 h.</span>
        </label>
        {error && (
          <p className="help error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary block" disabled={busy} onClick={() => void send()}>
          Envoyer le signalement
        </button>
      </div>
    </Sheet>
  )
}
