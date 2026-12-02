import { describe, expect, it } from 'vitest'
import { FLOOR_PLANS, PLAN_FLOORS, planFloorOf, planTarget, roomKind, roomName, shortCode } from '../src/lib/plan'

const ids = (f: 0 | 1 | 2) => FLOOR_PLANS[f].rooms.map((r) => r.roomId).filter(Boolean)

describe('plans du bâtiment Info / R&T', () => {
  it('relie chaque salle suivie du RDC à son local', () => {
    expect(ids(0).sort()).toEqual(
      ['AMPHI-RT', 'INFO-002', 'INFO-013', 'INFO-016', 'INFO-017', 'INFO-018', 'INFO-019', 'RT-001', 'RT-006-006BIS', 'RT-007', 'RT-012'].sort(),
    )
  })

  it('relie chaque salle suivie du 1er étage à son local', () => {
    expect(ids(1).sort()).toEqual(
      ['INFO-112', 'RT-102', 'RT-105', 'RT-106', 'RT-107', 'RT-108', 'RT-109', 'RT-110', 'RT-111', 'RT-115', 'RT-116'].sort(),
    )
  })

  it("n'a aucune salle suivie au 2e étage (numéros inconnus)", () => {
    expect(ids(2)).toEqual([])
    expect(FLOOR_PLANS[2].rooms.length).toBeGreaterThan(10)
  })

  it('numérote les quatre « 019 » du RDC de gauche à droite : 019, 018, 017, 016', () => {
    const row = FLOOR_PLANS[0].rooms.filter((r) => r.roomId?.match(/^INFO-01[6-9]$/)).sort((a, b) => a.b[0] - b.b[0])
    expect(row.map((r) => r.roomId)).toEqual(['INFO-019', 'INFO-018', 'INFO-017', 'INFO-016'])
  })

  it('nomme les locaux non suivis et laisse les « ? » sans nom', () => {
    const names = FLOOR_PLANS[0].rooms.map((r) => r.name)
    expect(names).toContain('Loge')
    expect(names).toContain('Secretariat Info')
    expect(FLOOR_PLANS[2].rooms.filter((r) => !r.tech && !r.name).length).toBe(7)
  })

  it("garde les textes hors locaux comme notes (toiture de l'amphi)", () => {
    expect(FLOOR_PLANS[1].notes.map((n) => n.t).join()).toMatch(/Toiture RDC/)
  })

  it('trouve l’étage et la cible d’une salle', () => {
    expect(planFloorOf('INFO-112')).toBe(1)
    expect(planFloorOf('CH-030')).toBe(null)
    expect(planTarget('RT-006BIS')).toBe('RT-006-006BIS')
    expect(shortCode('RT-006-006BIS')).toBe('006 / 006 bis')
    expect(shortCode('INFO-016')).toBe('016')
  })

  it('affiche les noms officiels des secrétariats et bureaux de département', () => {
    expect(roomName('Secretariat Info')).toBe('Secrétariat Informatique')
    expect(roomName('Secrétariat RT')).toBe('Secrétariat R&T')
    expect(roomName('Bureau prof Info')).toBe('Bureau Dept. Informatique')
    expect(roomName('Bureau prof RT')).toBe('Bureau Dept. R&T')
    expect(roomName('Réunion')).toBe(null)
    expect(roomName('San.')).toBe('WC')
  })

  it('normalise les escaliers : même taille partout, sans cage, gaine ni désenfumage', () => {
    for (const f of [0, 1, 2] as const) {
      for (const [, , w, h] of FLOOR_PLANS[f].stairs) expect([w, h]).toEqual([110, 50])
      const names = FLOOR_PLANS[f].rooms.map((r) => r.name ?? '')
      expect(names.join()).not.toMatch(/Gaine|Cage|désenfumage/)
    }
  })
})

describe('roomKind', () => {
  it('reconnaît les WC et les secrétariats', () => {
    expect(roomKind('San.')).toBe('wc')
    expect(roomKind('San. prof')).toBe('wc')
    expect(roomKind('Secretariat Info')).toBe('secretariat')
    expect(roomKind('Secrétariat RT')).toBe('secretariat')
    expect(roomKind('Bureau')).toBeNull()
    expect(roomKind(null)).toBeNull()
  })
  it('les plans ont des WC et deux secrétariats', () => {
    const all = PLAN_FLOORS.flatMap((f) => FLOOR_PLANS[f].rooms)
    expect(all.filter((r) => roomKind(r.name) === 'wc').length).toBeGreaterThan(10)
    expect(all.filter((r) => roomKind(r.name) === 'secretariat')).toHaveLength(2)
  })
})
