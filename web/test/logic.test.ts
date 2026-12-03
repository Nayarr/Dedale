import { describe, expect, it } from 'vitest'
import { atParis, ceilTo, dayKey, fmtDuration, fmtSynced, fmtTime, nextSchoolDays, reservableDays } from '../src/lib/time'
import { buildDayPlan, endOptions, initials, nextFreeGap, rowFromStatus, sortRows } from '../src/lib/rooms'
import type { ClassRow, LivePresence, RoomStatus } from '../src/lib/types'

const DAY = '2026-11-26' // jeudi, heure d'hiver (UTC+1)
const at = (h: string) => atParis(DAY, h)
const cls = (id: number, start: string, end: string, module = 'R1.01 Dev', cancelled = false): ClassRow => ({
  id,
  room_id: 'INFO-016',
  starts_at: at(start).toISOString(),
  ends_at: at(end).toISOString(),
  module,
  kind: null,
  cancelled,
  promo_name: 'FI1A',
})
const presence = (p: Partial<LivePresence>): LivePresence => ({
  id: 'p1',
  user_id: 'u1',
  room_id: 'INFO-016',
  mode: 'open',
  group_size: 3,
  note: null,
  starts_at: at('10:00').toISOString(),
  ends_at: at('12:00').toISOString(),
  checked_in_at: null,
  ended_at: null,
  end_reason: null,
  display_name: 'Alice',
  effective_end: at('12:00').toISOString(),
  ...p,
})

describe('heures de Paris', () => {
  it('convertit une heure locale en instant UTC (hiver et été)', () => {
    expect(at('14:00').toISOString()).toBe('2026-11-26T13:00:00.000Z')
    expect(atParis('2026-06-15', '14:00').toISOString()).toBe('2026-06-15T12:00:00.000Z')
    expect(fmtTime(at('09:05'))).toBe('09:05')
    expect(dayKey('2026-11-26T23:30:00Z')).toBe('2026-11-27')
  })

  it('formate durées et arrondis', () => {
    expect(fmtDuration(68 * 60_000)).toBe('1 h 08')
    expect(fmtDuration(25 * 60_000)).toBe('25 min')
    expect(fmtTime(ceilTo(at('10:42'), 15))).toBe('10:45')
  })

  it('propose les jours de cours sans le week-end', () => {
    expect(nextSchoolDays(at('10:00'))).toEqual(['2026-11-26', '2026-11-27', '2026-11-30', '2026-12-01'])
  })
})

describe('planning du jour', () => {
  it('intercale les créneaux libres entre les cours et marque le créneau courant', () => {
    const plan = buildDayPlan(DAY, [cls(1, '08:00', '09:30'), cls(2, '14:00', '15:30', 'R1.02 Web')], [], at('10:42'))
    expect(plan.map((s) => `${s.kind} ${fmtTime(s.start)}-${fmtTime(s.end)}${s.now ? ' *' : ''}`)).toEqual([
      'class 08:00-09:30',
      'free 09:30-14:00 *',
      'class 14:00-15:30',
      'free 15:30-19:30',
    ])
    expect(plan[0].label).toBe('R1.01 Dev · FI1A')
  })

  it('ignore les cours annulés et coupe une présence au début du cours', () => {
    const plan = buildDayPlan(
      DAY,
      [cls(1, '08:00', '09:30', 'Annulé', true), cls(2, '11:00', '12:30')],
      [presence({ mode: 'dnd', group_size: 4, note: 'SAE' })],
      at('10:30'),
    )
    expect(plan.map((s) => `${s.kind} ${fmtTime(s.start)}-${fmtTime(s.end)}`)).toEqual([
      'free 08:00-10:00',
      'dnd 10:00-11:00',
      'class 11:00-12:30',
      'free 12:30-19:30',
    ])
    expect(plan[1].label).toBe('Groupe de 4 · SAE')
  })

  it('regroupe les présences ouvertes du même créneau', () => {
    const plan = buildDayPlan(DAY, [], [presence({}), presence({ id: 'p2', group_size: 1 })], at('10:30'))
    expect(plan[1].label).toBe('Ouvert · 4 personnes sur place')
  })

  it("prolonge la journée jusqu'à une présence du soir", () => {
    const plan = buildDayPlan(DAY, [], [presence({ starts_at: at('19:30').toISOString(), effective_end: at('20:30').toISOString() })], at('19:40'))
    expect(plan.map((s) => `${s.kind} ${fmtTime(s.start)}-${fmtTime(s.end)}${s.now ? ' *' : ''}`)).toEqual(['free 08:00-19:30', 'open 19:30-20:30 *'])
  })

  it('trouve le prochain créneau libre de 30 min', () => {
    const gap = nextFreeGap(DAY, [cls(1, '14:00', '15:30'), cls(2, '15:45', '17:15')], at('14:00'), 30)
    expect(gap && `${fmtTime(gap.start)}-${fmtTime(gap.end)}`).toBe('17:15-19:30')
  })
})

describe('heures de fin proposées', () => {
  it('par tranches de 30 min, limitées à 2 h et au prochain cours (proposé lui aussi)', () => {
    expect(endOptions(at('10:42'), 120, at('14:00')).map(fmtTime)).toEqual(['11:30', '12:00', '12:30'])
    expect(endOptions(at('10:42'), 120, null).map(fmtTime)).toEqual(['11:30', '12:00', '12:30'])
    expect(endOptions(at('10:42'), 120, at('12:15')).map(fmtTime)).toEqual(['11:30', '12:00', '12:15'])
    expect(endOptions(at('13:50'), 120, at('14:00'))).toEqual([])
  })
})

describe('lignes de la liste', () => {
  const base: RoomStatus = {
    room_id: 'INFO-016',
    building_id: 'INFO',
    floor: 0,
    status: 'free',
    class_module: null,
    class_ends_at: null,
    people: 0,
    dnd_until: null,
    free_until: at('14:00').toISOString(),
  }
  it('décrit chaque état', () => {
    const now = at('10:42')
    expect(rowFromStatus(base, [], [], now)).toMatchObject({ pill: 'Libre', detail: "jusqu'à 14:00" })
    expect(rowFromStatus({ ...base, free_until: null }, [], [], now).detail).toBe('toute la journée')
    expect(rowFromStatus({ ...base, status: 'shared', people: 3 }, [presence({})], [], now)).toMatchObject({
      pill: '3 pers.',
      detail: "ouvert · jusqu'à 12:00",
    })
    expect(rowFromStatus({ ...base, status: 'dnd', people: 4, dnd_until: at('11:30').toISOString() }, [], [], now).detail).toBe('groupe de 4 · 11:30')
    expect(rowFromStatus({ ...base, status: 'class', class_module: 'R1.01', class_ends_at: at('12:45').toISOString() }, [], [], now).detail).toBe(
      'R1.01 · 12:45',
    )
  })

  it('trie : libres, partagées, puis le reste', () => {
    const now = at('10:42')
    const rows = sortRows([
      rowFromStatus({ ...base, room_id: 'RT-012', building_id: 'RT', status: 'dnd', people: 2, dnd_until: at('11:00').toISOString() }, [], [], now),
      rowFromStatus({ ...base, room_id: 'INFO-112', status: 'shared', people: 2 }, [], [], now),
      rowFromStatus({ ...base, room_id: 'CH-030', building_id: 'CHIMIE' }, [], [], now),
      rowFromStatus(base, [], [], now),
    ])
    expect(rows.map((r) => r.roomId)).toEqual(['INFO-016', 'CH-030', 'INFO-112', 'RT-012'])
  })
})

it('initiales des avatars', () => {
  expect(initials('Rayan')).toBe('RA')
  expect(initials('marie.k')).toBe('MK')
})

describe('reservableDays', () => {
  it('lundi : toute la semaine, du lundi au vendredi', () => {
    expect(reservableDays(atParis('2026-11-30', '09:00'))).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'])
  })
  it('jeudi : jeudi et vendredi seulement (pas la semaine suivante)', () => {
    expect(reservableDays(atParis('2026-12-03', '18:00'))).toEqual(['2026-12-03', '2026-12-04'])
  })
  it('samedi : seulement aujourd\'hui', () => {
    expect(reservableDays(atParis('2026-12-05', '10:00'))).toEqual(['2026-12-05'])
  })
  it('dimanche soir à Paris reste dimanche', () => {
    expect(reservableDays(new Date('2026-12-06T22:30:00Z'))).toEqual(['2026-12-06'])
  })
})
describe('fraîcheur des données', () => {
  const now = atParis('2026-12-03', '10:00')
  it('dit depuis quand', () => {
    expect(fmtSynced(atParis('2026-12-03', '09:48'), now)).toBe('Mis à jour il y a 12 min')
    expect(fmtSynced(atParis('2026-12-03', '07:05'), now)).toBe('Mis à jour à 07:05')
    expect(fmtSynced(atParis('2026-12-02', '18:15'), now)).toBe('Mis à jour hier à 18:15')
    expect(fmtSynced(atParis('2026-11-30', '18:15'), now)).toMatch(/^Mis à jour le lun\. 30 nov\.$/i)
  })
})
