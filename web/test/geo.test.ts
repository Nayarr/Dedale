import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { geoToPlan, isOnSite, UNITS_PER_M } from '../src/lib/geo'
import { STREET } from '../src/lib/plan'

/** distance (unités du plan) du point p au segment [a, b] */
function toSegment(p: [number, number], a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1])
}

describe('GPS -> plan', () => {
  it("~20,6 unités du plan par mètre (vue satellite au zoom 19)", () => {
    expect(UNITS_PER_M).toBeCloseTo(20.63, 1)
  })

  it('le bâtiment Chimie OSM tombe sur celui du plan', () => {
    const [x, y] = geoToPlan(48.776083, 2.374775)
    expect(x).toBeCloseTo(1183, 0)
    expect(y).toBeCloseTo(2229, 0)
    expect(isOnSite(x, y)).toBe(true)
  })

  it('la rue Paul Armangot du plan suit celle d’OpenStreetMap (à moins de 8 m)', () => {
    const osm = JSON.parse(readFileSync(new URL('../../docs/plans/vitry-osm-raw.json', import.meta.url), 'utf8'))
    const way = osm.elements.find((e: { id: number }) => e.id === 27448836)
    const pts: [number, number][] = way.geometry.map((g: { lat: number; lon: number }) => geoToPlan(g.lat, g.lon))
    // les deux bouts du tracé de la rue sur le plan
    const ends = STREET.d
      .slice(1)
      .split(' L')
      .map((q) => q.split(' ').map(Number) as [number, number])
    for (const e of ends) {
      const d = Math.min(...pts.slice(1).map((b, i) => toSegment(e, pts[i], b)))
      expect(d / UNITS_PER_M).toBeLessThan(8)
    }
  })

  it('Paris n’est pas sur le site', () => {
    expect(isOnSite(...geoToPlan(48.8566, 2.3522))).toBe(false)
  })
})
