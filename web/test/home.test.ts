import { describe, expect, it } from 'vitest'
import { courseParts, firstName, freeByBuilding, nextClassFor, startsLabel } from '../src/lib/home'
import { atParis } from '../src/lib/time'
import type { RoomStatus } from '../src/lib/types'

const DAY = '2026-11-26' // jeudi
const at = (h: string, d = DAY) => atParis(d, h)
const cls = (module: string, start: string, end: string, cancelled = false, d = DAY) => ({
  module,
  starts_at: at(start, d).toISOString(),
  ends_at: at(end, d).toISOString(),
  cancelled,
})

describe('prochain cours', () => {
  const list = [
    cls('FI1A-FI1A2-R1.01-Dev', '08:00', '10:00'),
    cls('FI1A-FI1A1-R1.05-SQL', '10:15', '12:15'),
    cls('FI1A-R1.02-Web', '10:15', '12:15', true),
    cls('FI1A-FI1A2-R1.03-Archi', '14:00', '16:00'),
    cls('FI1B-R1.04-Systeme', '10:30', '12:30'),
  ]
  it('garde le cours en cours, sinon le suivant de son groupe (pas les annulés ni les autres groupes)', () => {
    expect(nextClassFor(list, 'FI1A', 'FI1A2', at('09:00'))?.module).toBe('FI1A-FI1A2-R1.01-Dev')
    expect(nextClassFor(list, 'FI1A', 'FI1A2', at('10:00'))?.module).toBe('FI1A-FI1A2-R1.03-Archi')
    expect(nextClassFor(list, 'FI1A', 'FI1A1', at('10:00'))?.module).toBe('FI1A-FI1A1-R1.05-SQL')
    expect(nextClassFor(list, 'FI1A', 'FI1A2', at('16:00'))).toBeNull()
  })

  it('dit quand il commence', () => {
    const c = cls('x', '10:15', '12:15')
    expect(startsLabel(c.starts_at, c.ends_at, at('09:57'))).toBe('Dans 18 min')
    expect(startsLabel(c.starts_at, c.ends_at, at('11:00'))).toBe('En cours')
    expect(startsLabel(c.starts_at, c.ends_at, at('08:00'))).toBe("Aujourd'hui")
    expect(startsLabel(c.starts_at, c.ends_at, at('18:00', '2026-11-25'))).toBe('Demain')
    expect(startsLabel(c.starts_at, c.ends_at, at('18:00', '2026-11-23'))).toBe('Jeu. 26 nov.')
  })

  it('sépare le code et le nom du cours', () => {
    expect(courseParts('FI2A-FI2A1-R3.04-Qualité de dév.')).toEqual({ code: 'R3.04', name: 'Qualité de dév.' })
    expect(courseParts('FI1A-SAE1.01')).toEqual({ code: 'SAE1.01', name: null })
  })
})

it('compte les salles libres par bâtiment (réservables seulement)', () => {
  const s = (room_id: string, building_id: RoomStatus['building_id'], status: RoomStatus['status']): RoomStatus => ({
    room_id,
    building_id,
    status,
    floor: 0,
    class_module: null,
    class_ends_at: null,
    people: 0,
    dnd_until: null,
    free_until: null,
  })
  const statuses = [s('INFO-1', 'INFO', 'free'), s('INFO-2', 'INFO', 'shared'), s('INFO-3', 'INFO', 'class'), s('RT-1', 'RT', 'free'), s('RT-2', 'RT', 'free')]
  expect(freeByBuilding(statuses, new Set(['INFO-1', 'INFO-2', 'INFO-3', 'RT-1']))).toEqual({ INFO: 2, RT: 1, CHIMIE: 0, GEA: 0 })
})

it('prénom', () => {
  expect(firstName('Rayan O.')).toBe('Rayan')
  expect(firstName(null)).toBe('')
})
