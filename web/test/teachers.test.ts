import { describe, expect, it } from 'vitest'
import { atParis, fmtTime } from '../src/lib/time'
import { dayNavBounds, dayTitle, deptLabel, mondayOf, shortModule, stepSchoolDay, teacherDayPlan, teacherRow, weekSummary } from '../src/lib/teachers'
import type { TeacherClass, TeacherStatus } from '../src/lib/types'

const at = (d: string, h: string) => atParis(d, h)
const NOW = at('2026-11-26', '10:42')
const tc = (day: string, s: string, e: string, room: string | null, module = 'FI1A-FI1A2-R1.01-Dev'): TeacherClass => ({
  starts_at: at(day, s).toISOString(),
  ends_at: at(day, e).toISOString(),
  room_id: room,
  room_label: room,
  building_id: 'INFO',
  floor: 0,
  module,
  kind: null,
  promos: ['BUT Info 1'],
})
const base: TeacherStatus = {
  name: 'MARTIN', status: 'class', room_id: 'INFO-016', room_label: 'INFO-016', building_id: 'INFO', floor: 0,
  module: 'FI1A-FI1A2-R1.01-Dev', ends_at: at('2026-11-26', '12:45').toISOString(),
  last_room_label: null, last_ends_at: null, next_room_id: 'INFO-018', next_room_label: 'INFO-018', next_building_id: 'INFO',
  next_module: 'SAE 1.01', next_starts_at: at('2026-11-26', '14:00').toISOString(),
  free_from: at('2026-11-26', '12:45').toISOString(), free_until: at('2026-11-26', '14:00').toISOString(),
  departments: ['Informatique', 'Réseaux et Télécommunications'], week_classes: 4,
}

describe('profs', () => {
  it('raccourcit les modules Formadep', () => {
    expect(shortModule('FI1A-FI1A2-R1.01-Dev')).toBe('R1.01-Dev')
    expect(shortModule('RTAlt3B-RTAlt3B1-R5.17A Automatisatio')).toBe('R5.17A Automatisatio')
    expect(shortModule('TDC-NP2 R1.12 Psyc socia')).toBe('R1.12 Psyc socia')
    expect(shortModule('CH2GB-Physique')).toBe('CH2GB-Physique')
    expect(deptLabel(base.departments)).toBe('Info · R&T')
  })

  it('décrit chaque état dans la liste', () => {
    expect(teacherRow(base, NOW)).toMatchObject({ detail: 'R1.01-Dev · INFO-016', time: "jusqu'à 12:45" })
    expect(teacherRow({ ...base, status: 'free', last_room_label: 'RT-108' }, NOW)).toMatchObject({ detail: 'Dernier cours : RT-108', time: "jusqu'à 14:00" })
    expect(
      teacherRow({ ...base, status: 'off', free_until: null, next_starts_at: at('2026-11-30', '08:00').toISOString() }, NOW).detail,
    ).toBe('Prochain : lun. 30 nov. 08:00')
    expect(teacherRow({ ...base, status: 'off', next_starts_at: at('2026-11-27', '08:00').toISOString() }, NOW).detail).toBe('Prochain : demain 08:00')
  })

  it('planning du jour avec les trous « Pas de cours »', () => {
    const plan = teacherDayPlan(
      [tc('2026-11-26', '09:45', '12:45', 'INFO-016'), tc('2026-11-26', '08:00', '09:30', 'INFO-112'), tc('2026-11-26', '14:00', '15:30', 'INFO-018', 'SAE 1.01')],
      NOW,
    )
    expect(plan.map((s) => `${s.kind} ${fmtTime(s.start)}-${fmtTime(s.end)} ${s.label}${s.now ? ' *' : ''}`)).toEqual([
      'class 08:00-09:30 R1.01-Dev · INFO-112',
      'free 09:30-09:45 Pas de cours',
      'class 09:45-12:45 R1.01-Dev · INFO-016 *',
      'free 12:45-14:00 Pas de cours',
      'class 14:00-15:30 SAE 1.01 · INFO-018',
    ])
  })

  it('résume la semaine du lundi au vendredi', () => {
    expect(mondayOf(NOW)).toBe('2026-11-23')
    const w = weekSummary([tc('2026-11-30', '08:00', '10:00', 'GEA-02'), tc('2026-12-02', '13:30', '15:30', null)], '2026-11-30')
    expect(w.map((d) => `${d.label}: ${d.items.join(', ') || '—'}`)).toEqual([
      'Lun. 30: 08:00 – 10:00 · GEA-02',
      'Mar. 1: —',
      'Mer. 2: 13:30 – 15:30 · salle ?',
      'Jeu. 3: —',
      'Ven. 4: —',
    ])
  })
})

describe('navigation par jour (fiche prof)', () => {
  it('saute le week-end dans les deux sens', () => {
    expect(stepSchoolDay('2026-12-04', 1)).toBe('2026-12-07') // ven. → lun.
    expect(stepSchoolDay('2026-12-07', -1)).toBe('2026-12-04')
    expect(stepSchoolDay('2026-12-01', 1)).toBe('2026-12-02')
  })

  it('titre : aujourd’hui, demain, hier, sinon le jour de la semaine', () => {
    expect(dayTitle('2026-12-01', '2026-12-01')).toBe("Aujourd'hui")
    expect(dayTitle('2026-12-02', '2026-12-01')).toBe('Demain')
    expect(dayTitle('2026-11-30', '2026-12-01')).toBe('Hier')
    expect(dayTitle('2026-12-03', '2026-12-01')).toBe('Jeudi')
  })

  it('borne la navigation de 2 semaines avant à 3 semaines après', () => {
    expect(dayNavBounds('2026-12-01')).toEqual({ min: '2026-11-17', max: '2026-12-22' })
  })
})
