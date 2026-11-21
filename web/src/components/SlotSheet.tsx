import { useEffect, useState } from 'react'
import { Sheet } from './ui'
import { durationLabel, slotRange, useFilters, type Slot } from '../state/filters'
import { api } from '../lib/api'
import { addMin, atParis, dayKey, fmtDay, fmtTime, nextSchoolDays } from '../lib/time'
import { useNow } from '../state/hooks'

const DURATIONS = [30, 60, 120, 180]

/** Écran 06 : choisir un créneau (maintenant ou plus tard). */
export function SlotSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { slot, setSlot, building } = useFilters()
  const now = useNow()
  const [draft, setDraft] = useState<Slot>(slot)
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    if (open) setDraft(slot)
  }, [open, slot])

  const { from, to } = slotRange(draft, now)
  const valid = to > from && (draft.mode === 'now' || to > now)

  // aperçu du nombre de salles libres
  useEffect(() => {
    if (!open || !valid) return setCount(null)
    let cancelled = false
    const t = setTimeout(async () => {
      try {
        const rows = await api.freeRooms(from, to)
        if (!cancelled) setCount(rows.filter((r) => !building || r.building_id === building).length)
      } catch {
        if (!cancelled) setCount(null)
      }
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, valid, from.getTime(), to.getTime(), building])

  const days = nextSchoolDays(now)
  const todayKey = dayKey(now)
  const setLaterDuration = (m: number) => {
    const start = atParis(draft.day, draft.from)
    setDraft({ ...draft, to: fmtTime(addMin(start, m)) })
  }

  return (
    <Sheet open={open} onClose={onClose} title="Quand ?">
      <div className="stack gap-16">
        <div className="segmented" role="group" aria-label="Moment">
          <button aria-pressed={draft.mode === 'now'} onClick={() => setDraft({ ...draft, mode: 'now' })}>
            Maintenant
          </button>
          <button
            aria-pressed={draft.mode === 'later'}
            onClick={() => {
              const start = addMin(now, 60)
              const day = dayKey(now) === dayKey(start) && fmtTime(start) < '18:00' ? todayKey : days[1]
              const fromH = day === todayKey ? fmtTime(new Date(Math.ceil(start.getTime() / 1_800_000) * 1_800_000)) : '08:00'
              setDraft({ ...draft, mode: 'later', day, from: fromH, to: fmtTime(addMin(atParis(day, fromH), 120)) })
            }}
          >
            Plus tard
          </button>
        </div>

        {draft.mode === 'now' ? (
          <div className="stack gap-8">
            <span className="t-strong">Pendant</span>
            <div className="options" role="group" aria-label="Durée">
              {DURATIONS.map((m) => (
                <button key={m} className="option" aria-pressed={draft.duration === m} onClick={() => setDraft({ ...draft, duration: m })}>
                  {durationLabel(m)}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="stack gap-8">
              <span className="t-strong">Jour</span>
              <div className="options" role="group" aria-label="Jour">
                {days.map((d) => (
                  <button key={d} className="option" aria-pressed={draft.day === d} onClick={() => setDraft({ ...draft, day: d })}>
                    {d === todayKey ? 'Auj.' : capitalize(fmtDay(atParis(d, '12:00')).replace(/\s\S+$/, ''))}
                  </button>
                ))}
              </div>
            </div>
            <div className="stack gap-8">
              <span className="t-strong">Horaire</span>
              <div className="row gap-8">
                <label className="field grow">
                  <span className="t-caption">De</span>
                  <span className="input">
                    <input type="time" step={900} min="07:00" max="20:00" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
                  </span>
                </label>
                <label className="field grow">
                  <span className="t-caption">À</span>
                  <span className="input">
                    <input type="time" step={900} min="07:00" max="21:00" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
                  </span>
                </label>
              </div>
            </div>
            <div className="stack gap-8">
              <span className="t-strong">Durée rapide</span>
              <div className="options">
                {DURATIONS.map((m) => (
                  <button key={m} className="option" onClick={() => setLaterDuration(m)}>
                    {durationLabel(m)}
                  </button>
                ))}
                <button className="option" onClick={() => setDraft({ ...draft, from: '13:30', to: '17:30' })}>
                  Après-midi
                </button>
              </div>
            </div>
          </>
        )}

        {!valid && <p className="help error">L'heure de fin doit être après l'heure de début, et le créneau dans le futur.</p>}

        <button
          className="btn btn-primary block"
          disabled={!valid}
          onClick={() => {
            setSlot(draft)
            onClose()
          }}
        >
          {count == null ? 'Voir les salles libres' : count === 0 ? 'Aucune salle libre · voir quand même' : `Voir les ${count} salle${count > 1 ? 's' : ''} libre${count > 1 ? 's' : ''}`}
        </button>
      </div>
    </Sheet>
  )
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
