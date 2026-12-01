import { describe, expect, it } from 'vitest'
import { concerns, daySegments, isCourseCode, parcoursOf, groupCode, groupsOf, parseModule, promoLabel, sessionTag, sortPromos } from '../src/lib/edt'

describe('groupes tirés des intitulés Formadep', () => {
  it('sépare groupe de TD, demi-groupe de TP et cours', () => {
    expect(parseModule('FI1A-FI1A2-R1.05-SQL')).toEqual({ td: 'FI1A', tp: 'FI1A2', course: 'R1.05 SQL' })
    expect(parseModule('FI1A-R1.01-Dev')).toEqual({ td: 'FI1A', tp: null, course: 'R1.01 Dev' })
    expect(parseModule('RT2A-RTI2A1-SAE3.02  App. Commu.')).toEqual({ td: 'RT2A', tp: 'RTI2A1', course: 'SAE3.02 App. Commu.' })
    expect(parseModule('TDA-TPA1-NP2 R1.14 Anglais')).toMatchObject({ td: 'TDA', tp: 'TPA1' })
    expect(parseModule('FA3 GC2F-FA3 GC2F 1-Compta')).toMatchObject({ td: 'FA3 GC2F', tp: 'FA3 GC2F 1' })
    expect(parseModule('CH2AltG1-CH2AltG1TP1-TP chimie')).toMatchObject({ td: 'CH2AltG1', tp: 'CH2AltG1TP1' })
  })

  it("ne prend pas un code de cours pour un demi-groupe", () => {
    expect(parseModule('FA3A-R5A02-PPP')).toEqual({ td: 'FA3A', tp: null, course: 'R5A02 PPP' })
    expect(parseModule('FA3A-SAE5A01-DEV')).toMatchObject({ tp: null })
    expect(parseModule('RTAlt2-R312 Expres-Com')).toMatchObject({ td: 'RTAlt2', tp: null })
    expect(parseModule('FI2A-SAE3.A.01-Projet')).toMatchObject({ tp: null })
  })

  it('séance sans groupe : toute la promo', () => {
    expect(parseModule('Amphi de rentrée')).toEqual({ td: null, tp: null, course: 'Amphi de rentrée' })
    expect(concerns('Amphi de rentrée', 'FI1A', 'FI1A2')).toBe(true)
  })

  it('liste les groupes et demi-groupes avec des libellés courts', () => {
    const g = groupsOf([
      { module: 'FI1A-FI1A1-R1.05-SQL', n: 2 },
      { module: 'FI1A-FI1A2-R1.05-SQL', n: 2 },
      { module: 'FI1A-R1.01-Dev', n: 3 },
      { module: 'FI1B-R1.01-Dev', n: 3 },
      { module: 'FI1C-FI1C2-R1.01-Dev', n: 1 },
    ])
    expect(g.map((x) => [x.td, x.label, x.tps.map((t) => t.label)])).toEqual([
      ['FI1A', 'A', ['1', '2']],
      ['FI1B', 'B', []],
      ['FI1C', 'C', ['2']],
    ])
    // parcours GEA : pas de préfixe commun court -> libellé complet
    expect(groupsOf([{ module: 'GEMA-x-y', n: 1 }, { module: 'GPRH-x-y', n: 1 }]).map((x) => x.label)).toEqual(['GEMA', 'GPRH'])
  })

  it("filtre les séances d'un groupe et d'un demi-groupe", () => {
    expect(concerns('FI1A-R1.01-Dev', 'FI1A', 'FI1A2')).toBe(true)
    expect(concerns('FI1A-FI1A2-R1.05-SQL', 'FI1A', 'FI1A2')).toBe(true)
    expect(concerns('FI1A-FI1A1-R1.05-SQL', 'FI1A', 'FI1A2')).toBe(false)
    expect(concerns('FI1A-FI1A1-R1.05-SQL', 'FI1A', null)).toBe(true)
    expect(concerns('FI1B-R1.01-Dev', 'FI1A', null)).toBe(false)
    expect(groupCode('FI1A', 'FI1A2')).toBe('FI1A2')
    expect(groupCode('FA3A', null)).toBe('FA3A')
  })

  it('étiquette des séances', () => {
    const g = groupsOf([{ module: 'FI1A-FI1A2-R1.05-SQL', n: 1 }, { module: 'FI1B-x-y', n: 1 }])
    expect(sessionTag('FI1A-FI1A2-R1.05-SQL', null, 'CASTRO', g)).toBe('TP · demi-groupe 2')
    expect(sessionTag('FI1A-R1.01-Dev', null, 'PAGES', g)).toBe('TD · groupe A')
    expect(sessionTag('RT1B-R113 Maths', 'TD - 3', 'X', [])).toBe('TD · groupe RT1B')
    expect(sessionTag('FI1A-SAE1.04-Gérer', null, 'Autonomie FI1A', g)).toBe('En autonomie')
  })
})

describe('promos', () => {
  it('libellés lisibles', () => {
    expect(promoLabel('BUT Info 1').label).toBe('1re année')
    expect(promoLabel('BUT Info FI2').label).toBe('2e année · initiale')
    expect(promoLabel('BUT Info FA3').label).toBe('3e année · alternance')
    expect(promoLabel('RTAlt2').label).toBe('2e année · alternance')
    expect(promoLabel('GEA2 Alt').label).toBe('2e année · alternance')
    expect(promoLabel('CH3 MPF').label).toBe('3e année · initiale · MPF')
    expect(promoLabel('LP CAC')).toEqual({ year: null, alt: false, label: 'LP CAC' })
  })

  it("trie par année, l'initiale avant l'alternance, les autres formations à la fin", () => {
    const names = ['BUT Info FA3', 'LP X', 'BUT Info FI2', 'BUT Info 1', 'BUT Info FA2', 'BUT Info FI3']
    expect(sortPromos(names.map((name) => ({ name }))).map((p) => p.name)).toEqual([
      'BUT Info 1',
      'BUT Info FI2',
      'BUT Info FA2',
      'BUT Info FI3',
      'BUT Info FA3',
      'LP X',
    ])
  })
})

describe('journée', () => {
  const c = (s: string, e: string) => ({ starts_at: `2026-12-01T${s}:00+01:00`, ends_at: `2026-12-01T${e}:00+01:00` })
  it('intercale pauses et trous, repère la séance en cours', () => {
    const items = daySegments([c('09:45', '12:45'), c('08:00', '09:30'), c('14:00', '15:30')], new Date('2026-12-01T10:42:00+01:00'))
    expect(items.map((i) => i.kind)).toEqual(['class', 'pause', 'class', 'free', 'class'])
    expect(items.filter((i) => i.kind === 'class' && i.now)).toHaveLength(1)
  })
  it('séances qui se chevauchent : pas de trou négatif', () => {
    const items = daySegments([c('08:00', '10:00'), c('09:00', '11:00'), c('11:10', '12:00')], new Date('2026-12-01T07:00:00+01:00'))
    expect(items.map((i) => i.kind)).toEqual(['class', 'class', 'pause', 'class'])
  })
})

describe('cours mutualisés (bloc « éclair » de Formadep, sans groupe)', () => {
  it("un code de cours n'est pas un groupe", () => {
    expect(isCourseCode('R5A09')).toBe(true)
    expect(isCourseCode('SAE5.01')).toBe(true)
    expect(isCourseCode('RT1A')).toBe(false)
    expect(isCourseCode('FA3A')).toBe(false)
    expect(parseModule('R5A09-VirtAv')).toEqual({ td: null, tp: null, course: 'R5A09 VirtAv' })
    expect(groupsOf([{ module: 'R5A09-VirtAv', n: 3 }, { module: 'FA3A-R5A06-PMM', n: 2 }]).map((g) => g.td)).toEqual(['FA3A'])
  })

  it('cours de parcours : seulement le groupe de même lettre ; sans lettre : toute la promo', () => {
    expect(parcoursOf('R5A09 VirtAv')).toBe('A')
    expect(parcoursOf('R5C08 IA')).toBe('C')
    expect(parcoursOf('SAE5.01')).toBe(null)
    expect(parcoursOf('R1.01 Dev')).toBe(null)
    expect(concerns('R5A09-VirtAv', 'FA3A', null)).toBe(true)
    expect(concerns('R5C08-IA', 'FA3A', null)).toBe(false)
    expect(concerns('R5C08-IA', 'FA3C', null)).toBe(true)
    expect(concerns('SAE5.01', 'FA3A', null)).toBe(true)
    expect(concerns('R5A09-VirtAv', 'RTAlt2', null)).toBe(true)
    expect(sessionTag('R5A09-VirtAv', null, 'ATTAL', [])).toBe('Cours commun · parcours A')
  })
})
