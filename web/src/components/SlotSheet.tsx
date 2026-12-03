import { useEffect, useState } from 'react'
import { Sheet } from './ui'
import { durationLabel, slotRange, useFilters, type Slot } from '../state/filters'
import { api } from '../lib/api'
import { addMin, atParis, dayKey, fmtDay, fmtTime, nextSchoolDays } from '../lib/time'
import { useNow } from '../state/hooks'
import { CLOSING, OPENING } from '../lib/rooms'

const DURATIONS = [30, 60, 120, 180]

/** Jours proposés : aujourd'hui (si jour de cours) et les suivants, 5 jours de cours. */
const DAY_COUNT = 5

/** Créneau « plus tard » par défaut (2 h) : dans une heure aujourd'hui s'il finit avant la fermeture, sinon le prochain jour à l'ouverture. */
function laterSlot(base: Slot, now: Date): Slot {
  const days = nextSchoolDays(now, DAY_COUNT)
  const todayKey = dayKey(now)
  // dans une heure, à la demi-heure, pas avant l'ouverture
  const rounded = fmtTime(new Date(Math.ceil(addMin(now, 60).getTime() / 1_800_000) * 1_800_000))
  const todayFrom = rounded < OPENING ? OPENING : rounded
  const todayEnd = addMin(atParis(todayKey, todayFrom), 120)
  const today =
    days[0] === todayKey && atParis(todayKey, todayFrom) > now && dayKey(todayEnd) === todayKey && fmtTime(todayEnd) <= CLOSING
  const day = today ? todayKey : days.find((d) => d !== todayKey)!
  const from = today ? todayFrom : OPENING
  return { ...base, mode: 'later', day, from, to: fmtTime(addMin(atParis(day, from), 120)) }
}

/**
 * Écran 06 : choisir un créneau.
 * `laterOnly` (bouton « Plus tard » de la vue PC) : directement les jours et horaires, sans le choix Maintenant / Plus tard.
 */
export function SlotSheet({ open, onClose, laterOnly = false }: { open: boolean; onClose: () => void; laterOnly?: boolean }) {
  const { slot, setSlot, building } = useFilters()
  const now = useNow()
  const [draft, setDraft] = useState<Slot>(slot)
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    if (open) setDraft(laterOnly && slot.mode !== 'later' ? laterSlot(slot, new Date()) : slot)
  }, [open, slot, laterOnly])

  const { from, to } = slotRange(draft, now)
  // « plus tard » : dans les heures d'ouverture de l'IUT
  const inHours = draft.mode === 'now' || (draft.from >= OPENING && draft.to <= CLOSING)
  const valid = to > from && (draft.mode === 'now' || to > now) && inHours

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

  const days = nextSchoolDays(now, DAY_COUNT)
  const todayKey = dayKey(now)
  // durée rapide en cours : déduite des heures, elle reste allumée tant qu'elle correspond au créneau
  const laterMinutes = Math.round((atParis(draft.day, draft.to).getTime() - atParis(draft.day, draft.from).getTime()) / 60_000)
  const afternoon = draft.from === '13:30' && draft.to === '17:30'
  const setLaterDuration = (m: number) => {
    const start = atParis(draft.day, draft.from)
    setDraft({ ...draft, to: fmtTime(addMin(start, m)) })
  }

  return (
    <Sheet open={open} onClose={onClose} title={laterOnly ? 'Plus tard' : 'Quand ?'}>
      <div className="stack gap-16">
        {!laterOnly && (
          <div className="segmented" role="group" aria-label="Moment">
            <button aria-pressed={draft.mode === 'now'} onClick={() => setDraft({ ...draft, mode: 'now' })}>
              Maintenant
            </button>
            <button aria-pressed={draft.mode === 'later'} onClick={() => setDraft(draft.mode === 'later' ? draft : laterSlot(draft, now))}>
              Plus tard
            </button>
          </div>
        )}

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
                    <input type="time" step={900} min={OPENING} max={CLOSING} value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
                  </span>
                </label>
                <label className="field grow">
                  <span className="t-caption">À</span>
                  <span className="input">
                    <input type="time" step={900} min={OPENING} max={CLOSING} value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
                  </span>
                </label>
              </div>
            </div>
            <div className="stack gap-8">
              <span className="t-strong">Durée rapide</span>
              <div className="options" role="group" aria-label="Durée rapide">
                {DURATIONS.map((m) => (
                  <button key={m} className="option" aria-pressed={!afternoon && laterMinutes === m} onClick={() => setLaterDuration(m)}>
                    {durationLabel(m)}
                  </button>
                ))}
                <button className="option" aria-pressed={afternoon} onClick={() => setDraft({ ...draft, from: '13:30', to: '17:30' })}>
                  Après-midi
                </button>
              </div>
            </div>
          </>
        )}

        {!valid && (
          <p className="help error">
            {inHours ? "L'heure de fin doit être après l'heure de début, et le créneau dans le futur." : `L'IUT est ouvert de ${OPENING} à ${CLOSING} : choisis un créneau entre les deux.`}
          </p>
        )}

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
