import { describe, expect, it } from 'vitest'
import { angleDiff, panBy, project, rotateAt, unproject, zoomAt, type MapCam } from '../src/lib/mapCamera'

const cam: MapCam = { s: 0.4, tx: 120, ty: -60, a: 0.43 }
const close = (p: [number, number], q: [number, number]) => {
  expect(p[0]).toBeCloseTo(q[0], 6)
  expect(p[1]).toBeCloseTo(q[1], 6)
}

describe('caméra des cartes (façon Google Maps)', () => {
  for (const sq of [1, 0.55]) {
    it(`écran <-> plan sont inverses (écrasement ${sq})`, () => {
      close(project(cam, sq, ...unproject(cam, sq, 300, 410)), [300, 410])
    })

    it(`tourner garde le point sous le doigt (écrasement ${sq})`, () => {
      const under = unproject(cam, sq, 250, 500)
      const r = rotateAt(cam, sq, 0.8, 250, 500)
      close(project(r, sq, ...under), [250, 500])
      expect(r.a).toBeCloseTo(cam.a + 0.8)
    })

    it(`zoomer garde le point sous le doigt (écrasement ${sq})`, () => {
      const under = unproject(cam, sq, 40, 90)
      const z = zoomAt(cam, 1.7, 40, 90, 0.05, 2)
      close(project(z, sq, ...under), [40, 90])
    })
  }

  it('déplacer décale tout de la même quantité', () => {
    const p = project(cam, 1, 100, 200)
    close(project(panBy(cam, 15, -7), 1, 100, 200), [p[0] + 15, p[1] - 7])
  })

  it('le zoom reste dans ses bornes', () => {
    expect(zoomAt(cam, 100, 0, 0, 0.1, 1).s).toBe(1)
    expect(zoomAt(cam, 0.001, 0, 0, 0.1, 1).s).toBe(0.1)
  })

  it("l'écart d'angle prend le plus court chemin", () => {
    expect(angleDiff(0.1, 2 * Math.PI - 0.1)).toBeCloseTo(0.2)
    expect(angleDiff(-3, 3)).toBeCloseTo(2 * Math.PI - 6)
  })
})
