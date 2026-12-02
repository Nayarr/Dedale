// Caméra commune aux cartes 2D et 3D, façon Google Maps : on se déplace, on zoome et on tourne autour du
// point sous le doigt (ou la souris), pas autour d'un centre fixe — le site a trois bâtiments, pas de centre.
//
// Un point du plan (x, y) s'affiche en (A·s·x + C·s·y + tx, B·s·x + D·s·y + ty), avec la rotation `a`
// et un écrasement vertical `sq` : 1 pour la 2D (vue de dessus), 0,55 pour la 3D isométrique « à plat ».

export interface MapCam {
  /** échelle (pixels par unité du plan) */
  s: number
  tx: number
  ty: number
  /** rotation de la vue (radians) */
  a: number
}

export const matOf = (a: number, sq: number) => ({ A: Math.cos(a), C: -Math.sin(a), B: sq * Math.sin(a), D: sq * Math.cos(a) })

/** Plan -> écran. */
export function project(c: MapCam, sq: number, x: number, y: number): [number, number] {
  const m = matOf(c.a, sq)
  return [m.A * c.s * x + m.C * c.s * y + c.tx, m.B * c.s * x + m.D * c.s * y + c.ty]
}

/** Écran -> plan. */
export function unproject(c: MapCam, sq: number, X: number, Y: number): [number, number] {
  const m = matOf(c.a, sq)
  const u = (X - c.tx) / c.s
  const v = (Y - c.ty) / c.s
  const det = m.A * m.D - m.B * m.C
  return [(m.D * u - m.C * v) / det, (-m.B * u + m.A * v) / det]
}

/** Matrice SVG `matrix(…)` de la caméra. */
export function svgMatrix(c: MapCam, sq: number): string {
  const m = matOf(c.a, sq)
  return `matrix(${m.A * c.s} ${m.B * c.s} ${m.C * c.s} ${m.D * c.s} ${c.tx} ${c.ty})`
}

export const panBy = (c: MapCam, dx: number, dy: number): MapCam => ({ ...c, tx: c.tx + dx, ty: c.ty + dy })

/** Zoom d'un facteur f ; le point de l'écran (px, py) reste sous le doigt. */
export function zoomAt(c: MapCam, f: number, px: number, py: number, min: number, max: number): MapCam {
  const s = Math.min(Math.max(c.s * f, Math.min(min, c.s)), Math.max(max, c.s))
  const k = s / c.s
  return { ...c, s, tx: px - (px - c.tx) * k, ty: py - (py - c.ty) * k }
}

/** Rotation de da radians autour du point de l'écran (px, py), qui reste sous le doigt. */
export function rotateAt(c: MapCam, sq: number, da: number, px: number, py: number): MapCam {
  const [x, y] = unproject(c, sq, px, py)
  const a = c.a + da
  const n = matOf(a, sq)
  return { ...c, a, tx: px - (n.A * x + n.C * y) * c.s, ty: py - (n.B * x + n.D * y) * c.s }
}

/** Écart d'angle ramené entre -π et π (pour la boussole et le retour au nord par le plus court). */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI)
  if (d > Math.PI) d -= 2 * Math.PI
  if (d < -Math.PI) d += 2 * Math.PI
  return d
}

/** Caméra d'échelle s et d'angle a qui montre le point du plan (x, y) au point de l'écran (X, Y). */
export function camAt(sq: number, x: number, y: number, X: number, Y: number, s: number, a: number): MapCam {
  const m = matOf(a, sq)
  return { s, a, tx: X - (m.A * x + m.C * y) * s, ty: Y - (m.B * x + m.D * y) * s }
}

/**
 * Étape k (0 → 1) d'un vol de la caméra c0 vers c1, dans un écran W × H : le point du plan au centre de
 * l'écran glisse en ligne droite, l'échelle varie en proportion (zoom régulier à l'œil) et l'angle tourne par
 * le plus court chemin.
 */
export function lerpCam(c0: MapCam, c1: MapCam, sq: number, k: number, W: number, H: number): MapCam {
  if (k <= 0) return c0
  if (k >= 1) return c1
  const [x0, y0] = unproject(c0, sq, W / 2, H / 2)
  const [x1, y1] = unproject(c1, sq, W / 2, H / 2)
  const s = c0.s * Math.pow(c1.s / c0.s, k)
  const a = c0.a + angleDiff(c1.a, c0.a) * k
  return camAt(sq, x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, W / 2, H / 2, s, a)
}

/** Accélère puis freine (vols de caméra). */
export const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
