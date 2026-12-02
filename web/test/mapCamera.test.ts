import { describe, expect, it } from 'vitest'
import { angleDiff, camAt, lerpCam, panBy, project, rotateAt, unproject, zoomAt, type MapCam } from '../src/lib/mapCamera'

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

    it(`camAt montre le point demandé à l'endroit demandé (écrasement ${sq})`, () => {
      close(project(camAt(sq, 1200, 640, 180, 300, 0.5, 1.1), sq, 1200, 640), [180, 300])
    })

    it(`un vol part de la caméra de départ et arrive pile sur celle d'arrivée (écrasement ${sq})`, () => {
      const to = camAt(sq, 1500, 900, 200, 340, 0.9, -2.9)
      expect(lerpCam(cam, to, sq, 0, 400, 800)).toEqual(cam)
      expect(lerpCam(cam, to, sq, 1, 400, 800)).toEqual(to)
      const mid = lerpCam(cam, to, sq, 0.5, 400, 800)
      expect(mid.s).toBeCloseTo(Math.sqrt(cam.s * to.s))
      // tourne par le plus court : de 0,43 à -2,9 rad, en passant par π et non par 0
      expect(Math.abs(angleDiff(mid.a, cam.a))).toBeLessThan(Math.PI / 2 + 0.01)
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
