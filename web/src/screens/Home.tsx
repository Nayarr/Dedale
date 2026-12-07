import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ChevronDown, Clock, RotateCw } from 'lucide-react'
import { api } from '../lib/api'
import { BUILDINGS, BUILDING_ORDER, nextFreeGap, rowFromFree, rowFromStatus, sortRows, type RowView } from '../lib/rooms'
import { dayKey, fmtDay, fmtTime } from '../lib/time'
import type { ClassRow, FreeRoom } from '../lib/types'
import { durationLabel, slotLabel, useFilters, useSlotRange } from '../state/filters'
import { useDesktop, useNow } from '../state/hooks'
import { useSite } from '../state/site'
import { Banner, RoomRow, Shapes } from '../components/ui'
import { SlotSheet } from '../components/SlotSheet'
import { CurrentPresenceLink, PendingPresenceCard, UpcomingReservations } from '../components/PresenceCards'

/** Écrans 05 (liste), 07 (aucune salle), 08 (chargement), 14 (présence à valider), 24 (hors ligne). */
export function Home() {
  const desktop = useDesktop()
  const now = useNow()
  const { id: selected } = useParams()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { data, loading, stale, online, refresh, myPresence, myReservations } = useSite()
  const { slot, building, setBuilding, floor } = useFilters()
  const { from, to } = useSlotRange(now)
  const [sheet, setSheet] = useState(false)
  const [free, setFree] = useState<FreeRoom[] | null>(null)
  const [laterClasses, setLaterClasses] = useState<ClassRow[] | null>(null)

  // salles libres sur tout le créneau
  useEffect(() => {
    let cancelled = false
    if (!online) return setFree(null)
    api
      .freeRooms(from, to)
      .then((r) => !cancelled && setFree(r))
      .catch(() => !cancelled && setFree(null))
    return () => {
      cancelled = true
    }
  }, [from, to, online, data?.updatedAt])

  // séances du jour choisi (pour « libres un peu plus tard » sur un autre jour)
  const slotDay = dayKey(from)
  useEffect(() => {
    if (!data || slotDay === data.day || !online) return setLaterClasses(null)
    let cancelled = false
    api.dayClasses(slotDay).then((c) => !cancelled && setLaterClasses(c)).catch(() => {})
    return () => {
      cancelled = true
    }
  }, [slotDay, data, online])

  const matches = (b: string, f: number | null) => (!building || b === building) && (floor == null || f === floor)
  const bookable = useMemo(() => new Set((data?.rooms ?? []).filter((r) => r.bookable).map((r) => r.id)), [data])

  const { available, others } = useMemo(() => {
    if (!data) return { available: [] as RowView[], others: [] as RowView[] }
    const statuses = data.statuses.filter((s) => bookable.has(s.room_id) && matches(s.building_id, s.floor))
    if (slot.mode === 'later') {
      const rows = (free ?? []).filter((f) => matches(f.building_id, f.floor)).map(rowFromFree)
      return { available: sortRows(rows), others: [] }
    }
    // maintenant : si free_rooms n'a pas répondu (hors ligne), on se fie à l'état en direct
    const freeIds = free ? new Set(free.map((f) => f.room_id)) : null
    const rows = statuses.map((s) => rowFromStatus(s, data.live, data.reports, now))
    const avail = rows.filter((r) => (freeIds ? freeIds.has(r.roomId) : r.state === 'free' || r.state === 'shared'))
    const rest = rows.filter((r) => !avail.includes(r) && r.state !== 'class')
    return { available: sortRows(avail), others: sortRows(rest) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, free, slot.mode, building, floor, bookable, now])

  const pending = myPresence && !myPresence.checked_in_at ? myPresence : null
  const current = myPresence?.checked_in_at ? myPresence : null
  const announcement = data?.announcements[0]
  const count = available.length

  const header = (
    <>
      <div className={desktop ? 'row' : 'pad'} style={desktop ? { justifyContent: 'space-between', alignItems: 'flex-end' } : undefined}>
        <div>
          <span className="t-caption">IUT Créteil-Vitry · site de Vitry</span>
          <h1 className="t-title" style={{ marginTop: 4 }}>
            {desktop ? `${count} salle${count > 1 ? 's' : ''} libre${count > 1 ? 's' : ''}` : 'Site de Vitry'}
          </h1>
          {desktop && <span className="t-caption">{slotLabel(slot, now)} · {stale ? `données de ${data ? fmtTime(data.updatedAt) : '—'}` : 'à jour'}</span>}
        </div>
      </div>
      {!desktop && (
        <div className="pad mt-16">
          <section className="hero" aria-live="polite">
            <Shapes />
            <div className="hero-count">{loading ? '…' : count}</div>
            <div className="t-sub" style={{ maxWidth: 170, marginTop: 4 }}>
              {count > 1 ? 'salles libres' : 'salle libre'}
              <br />
              {slot.mode === 'now' ? 'maintenant' : fmtDay(from) === fmtDay(now) ? 'sur ce créneau' : fmtDay(from)}
            </div>
            <button className="hero-chip" onClick={() => setSheet(true)}>
              <Clock size={14} aria-hidden /> {fmtTime(from)} → {fmtTime(to)}
            </button>
          </section>
        </div>
      )}
    </>
  )

  return (
    <main className="screen">
      {header}

      {!desktop && (
        <div className="pad stack gap-12 mt-16">
          <div className="row gap-8">
            <button className="select-chip" onClick={() => setSheet(true)}>
              {slot.mode === 'now' ? 'Maintenant' : capitalize(fmtDay(from))} <ChevronDown size={16} aria-hidden />
            </button>
            <button className="select-chip" onClick={() => setSheet(true)}>
              {slot.mode === 'now' ? `Pendant ${durationLabel(slot.duration)}` : `${slot.from} → ${slot.to}`} <ChevronDown size={16} aria-hidden />
            </button>
          </div>
          <BuildingChips value={building} onChange={setBuilding} split />
        </div>
      )}

      <div className={`${desktop ? 'mt-16' : 'pad mt-16'} stack gap-12`}>
        {stale && data && (
          <Banner kind="error">
            Hors ligne. Les salles affichées datent de {fmtTime(data.updatedAt)} et peuvent avoir changé. Annonces et signalements indisponibles.
          </Banner>
        )}
        {announcement && !stale && <Banner kind={announcement.level === 'info' ? 'info' : 'warning'}>{announcement.message}</Banner>}
        {pending && <PendingPresenceCard p={pending} />}
        {current && <CurrentPresenceLink p={current} />}
        <UpcomingReservations items={myReservations} />
      </div>

      <div className={desktop ? 'mt-16' : 'pad mt-16'}>
        {loading ? (
          <Skeleton />
        ) : !data ? (
          <Banner kind="error">Impossible de charger les salles. Vérifie ta connexion.</Banner>
        ) : count === 0 ? (
          <EmptyState from={from} to={to} classes={slotDay === data.day ? data.classes : (laterClasses ?? [])} />
        ) : (
          <ByBuilding rows={available} desktop={desktop} selected={selected} label="libre" />
        )}
        {others.length > 0 && count > 0 && (
          <>
            <h2 className="t-h2 section-title">Occupées ou bientôt prises</h2>
            <ByBuilding rows={others} desktop={desktop} selected={selected} />
          </>
        )}
        {stale && (
          <button className="btn btn-secondary block mt-16" onClick={() => void refresh()}>
            <RotateCw size={18} aria-hidden /> Réessayer
          </button>
        )}
        {stale && (
          <button className="btn btn-text block mt-8" onClick={() => navigate('/moi/bug', { state: { path: pathname } })}>
            Ça ne revient pas ? Signaler un bug
          </button>
        )}
      </div>
      <SlotSheet open={sheet} onClose={() => setSheet(false)} />
    </main>
  )

  function EmptyState({ from, to, classes }: { from: Date; to: Date; classes: ClassRow[] }) {
    const later = useMemo(() => {
      if (!data) return []
      const out: { id: string; b: keyof typeof BUILDINGS; f: number | null; start: Date; end: Date }[] = []
      for (const r of data.rooms) {
        if (!r.bookable || !matches(r.building_id, r.floor)) continue
        const gap = nextFreeGap(dayKey(from), classes.filter((c) => c.room_id === r.id), from, 30)
        if (gap) out.push({ id: r.id, b: r.building_id, f: r.floor, ...gap })
      }
      return out.sort((a, b) => a.start.getTime() - b.start.getTime()).slice(0, 4)
    }, [from, classes])
    return (
      <div className="stack gap-16">
        <div>
          <h2 className="t-title">Aucune salle libre</h2>
          <p className="t-muted" style={{ margin: '4px 0 0' }}>
            De {fmtTime(from)} à {fmtTime(to)} · {fmtDay(from)}
          </p>
        </div>
        <div className="card">
          {building ? `Toutes les salles du bâtiment ${BUILDINGS[building].short} sont prises sur ce créneau.` : 'Toutes les salles sont prises sur ce créneau.'}
        </div>
        {later.length > 0 && (
          <>
            <h3 className="t-h2">Libres un peu plus tard</h3>
            <ul className="room-list">
              {later.map((l) => (
                <RoomRow
                  key={l.id}
                  row={{ roomId: l.id, building: l.b, floor: l.f, state: 'free', pill: `Dès ${fmtTime(l.start)}`, detail: `jusqu'à ${fmtTime(l.end)}` }}
                />
              ))}
            </ul>
          </>
        )}
        {building && (
          <button className="btn btn-secondary block" onClick={() => setBuilding(null)}>
            Voir les autres bâtiments
          </button>
        )}
      </div>
    )
  }
}

/** Salles rangées par bâtiment (Info, R&T, Chimie, GEA), puis par étage et numéro. */
function ByBuilding({ rows, desktop, selected, label }: { rows: RowView[]; desktop: boolean; selected?: string; label?: string }) {
  const groups = BUILDING_ORDER.map((b) => ({
    b,
    rows: rows
      .filter((r) => r.building === b)
      .sort((x, y) => (x.floor ?? 9) - (y.floor ?? 9) || x.roomId.localeCompare(y.roomId)),
  })).filter((g) => g.rows.length > 0)
  return (
    <div className="stack gap-20">
      {groups.map(({ b, rows: list }) => (
        <section key={b} className={`building-group ${BUILDINGS[b].cls}`} aria-label={BUILDINGS[b].name}>
          <h2 className="building-title">
            <span className="dot" aria-hidden />
            {BUILDINGS[b].name}
            {label && (
              <span className="t-caption">
                {list.length} {label}
                {list.length > 1 ? 's' : ''}
              </span>
            )}
          </h2>
          <ul className={desktop ? 'room-grid' : 'room-list'}>
            {list.map((r) => (
              <RoomRow key={r.roomId} row={r} current={r.roomId === selected} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

export function BuildingChips({
  value,
  onChange,
  split = false,
}: {
  value: string | null
  onChange: (b: (typeof BUILDING_ORDER)[number] | null) => void
  /** « Tout » sur sa ligne, les bâtiments en dessous : tout tient dans la largeur du téléphone */
  split?: boolean
}) {
  const all = (
    <button className="chip" aria-pressed={value === null} onClick={() => onChange(null)}>
      Tout
    </button>
  )
  const buildings = BUILDING_ORDER.map((b) => (
    <button key={b} className={`chip ${BUILDINGS[b].cls}`} aria-pressed={value === b} onClick={() => onChange(value === b ? null : b)}>
      <span className="dot" style={{ background: 'var(--b)' }} aria-hidden />
      {BUILDINGS[b].short}
    </button>
  ))
  if (split)
    return (
      <div className="chips chips-split" role="group" aria-label="Bâtiment">
        {all}
        <div className="chips-row">{buildings}</div>
      </div>
    )
  return (
    <div className="chips" role="group" aria-label="Bâtiment">
      {all}
      {buildings}
    </div>
  )
}

function Skeleton() {
  return (
    <div className="stack gap-12" aria-busy="true" aria-label="Chargement des salles">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="skeleton" style={{ height: 76, borderRadius: 20 }} />
      ))}
    </div>
  )
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
