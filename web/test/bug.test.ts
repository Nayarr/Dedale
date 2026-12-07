import { describe, expect, it } from 'vitest'
import { areaFromPath, bugContext, describeDevice, enqueueBug, readQueue, type BugDraft } from '../src/lib/bug'

function memoryStorage(): Storage {
  const m = new Map<string, string>()
  return {
    get length() {
      return m.size
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  }
}

describe('areaFromPath', () => {
  it('range chaque écran dans sa partie de l’appli', () => {
    expect(areaFromPath('/')).toBe('accueil')
    expect(areaFromPath('/salles')).toBe('salles')
    expect(areaFromPath('/salle/INFO-016')).toBe('salles')
    expect(areaFromPath('/presence')).toBe('salles')
    expect(areaFromPath('/carte/RT-108')).toBe('carte')
    expect(areaFromPath('/edt/formation')).toBe('edt')
    expect(areaFromPath('/profs/MARTIN')).toBe('profs')
  })
  it('laisse choisir pour les autres écrans', () => {
    expect(areaFromPath('/moi')).toBeNull()
    expect(areaFromPath('/moi/bug')).toBeNull()
  })
})

describe('describeDevice', () => {
  it('reconnaît navigateur et appareil', () => {
    expect(
      describeDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'),
    ).toBe('Safari, iPhone')
    expect(describeDevice('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')).toBe(
      'Chrome, Android',
    )
    expect(describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0')).toBe(
      'Edge, Windows',
    )
    expect(describeDevice('Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0')).toBe('Firefox, Linux')
    expect(describeDevice('')).toBe('Navigateur')
  })
})

describe('bugContext', () => {
  it('joint l’écran, l’heure et l’erreur (tronquée)', () => {
    const c = bugContext({ path: '/edt', error: 'x'.repeat(5000) }, new Date('2026-12-08T13:32:00Z'))
    expect(c.path).toBe('/edt')
    expect(c.at).toBe('2026-12-08T13:32:00.000Z')
    expect(c.error).toHaveLength(2000)
    expect(typeof c.version).toBe('string')
  })
  it('sans écran d’origine', () => {
    const c = bugContext(null)
    expect(c.path).toBeNull()
    expect(c).not.toHaveProperty('error')
  })
})

describe('file d’attente hors ligne', () => {
  const draft = (n: number): BugDraft => ({ area: 'autre', description: `bug ${n}`, context: bugContext(null) })
  it('garde les signalements dans l’ordre', () => {
    const s = memoryStorage()
    enqueueBug(draft(1), s)
    enqueueBug(draft(2), s)
    expect(readQueue(s).map((d) => d.description)).toEqual(['bug 1', 'bug 2'])
  })
  it('ne garde que les 10 derniers', () => {
    const s = memoryStorage()
    for (let i = 1; i <= 12; i++) enqueueBug(draft(i), s)
    const q = readQueue(s)
    expect(q).toHaveLength(10)
    expect(q[0].description).toBe('bug 3')
  })
  it('ignore une file illisible', () => {
    const s = memoryStorage()
    s.setItem('sr:bug-queue', '{pas du json')
    expect(readQueue(s)).toEqual([])
  })
})
