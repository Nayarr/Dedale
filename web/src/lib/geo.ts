import { INFO_RT_CENTER } from './plan'

/*
 * Passage des coordonnées GPS au repère du plan.
 *
 * Les abords du plan ont été relevés sur la vue satellite de Google Maps (zoom 19, nord en haut) : 4,06 unités
 * du plan par pixel, et un pixel y vaut 156 543 × cos(latitude) / 2^19 mètres, soit ≈ 20,6 unités par mètre.
 * Le plan est donc orienté nord en haut, sans rotation.
 * Point d'appui : le bâtiment Chimie, qui a la même emprise sur le plan (1 185 × 1 421 unités, soit 57 × 69 m)
 * que le bâtiment OpenStreetMap n° 139560867 (58 × 69 m). Contrôle : les deux bouts de la rue Paul Armangot
 * du plan tombent à 2 et 4 m de la rue relevée dans OpenStreetMap (docs/plans/vitry-osm-raw.json).
 */
const ANCHOR = { lat: 48.776083, lon: 2.374775, x: 1183, y: 2229 }
const M_PER_DEG_LAT = 111_320
const M_PER_DEG_LON = M_PER_DEG_LAT * Math.cos((ANCHOR.lat * Math.PI) / 180)
/** unités du plan par mètre */
export const UNITS_PER_M = 4.06 / ((156_543.03 * Math.cos((ANCHOR.lat * Math.PI) / 180)) / 2 ** 19)

/** Position GPS -> point du plan (x vers l'est, y vers le sud). */
export function geoToPlan(lat: number, lon: number): [number, number] {
  return [ANCHOR.x + (lon - ANCHOR.lon) * M_PER_DEG_LON * UNITS_PER_M, ANCHOR.y - (lat - ANCHOR.lat) * M_PER_DEG_LAT * UNITS_PER_M]
}

/** au-delà, on n'est pas sur le site (la GEA est à ~420 m du bâtiment Info / R&T) */
const SITE_RADIUS_M = 600

/** Distance (m) entre un point du plan et le bâtiment Info / R&T. */
export function distanceToSite(x: number, y: number): number {
  return Math.hypot(x - INFO_RT_CENTER[0], y - INFO_RT_CENTER[1]) / UNITS_PER_M
}

export const isOnSite = (x: number, y: number) => distanceToSite(x, y) <= SITE_RADIUS_M
