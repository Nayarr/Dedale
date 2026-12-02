import { useCallback, useEffect, useRef, type Dispatch, type PointerEvent as RPointerEvent, type RefObject, type SetStateAction } from 'react'
import { angleDiff, easeInOut, lerpCam, panBy, rotateAt, zoomAt, type MapCam } from '../lib/mapCamera'

/**
 * Gestes des cartes, comme Google Maps.
 * Téléphone : un doigt déplace ; deux doigts pincent (zoom), glissent (déplacent) et tournent (au-delà
 * d'environ 10° de torsion, pour ne pas tourner en zoomant) ; double appui = zoom avant.
 * PC : glisser déplace ; molette = zoom sous le curseur ; clic droit ou Ctrl + glisser = tourner ;
 * double clic = zoom avant.
 */
export function useMapGestures(opts: {
  ref: RefObject<Element | null>
  sq: number
  setCam: Dispatch<SetStateAction<MapCam>>
  /** bornes du zoom, relues à chaque geste (elles dépendent du cadrage) */
  limits: () => { min: number; max: number }
  /** appelé dès que la personne touche la carte (pour quitter le suivi de la boussole) */
  onInteract?: () => void
}) {
  const { ref, sq, setCam } = opts
  const limitsRef = useRef(opts.limits)
  limitsRef.current = opts.limits
  const interactRef = useRef(opts.onInteract)
  interactRef.current = opts.onInteract
  const pointers = useRef(new Map<number, { x: number; y: number; type: string }>())
  const moved = useRef(0)
  const twist = useRef({ total: 0, rotating: false })
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null)
  const anim = useRef<number | null>(null)
  const stop = () => {
    if (anim.current) cancelAnimationFrame(anim.current)
    anim.current = null
  }

  const local = (x: number, y: number): [number, number] => {
    const r = ref.current?.getBoundingClientRect()
    return r ? [x - r.left, y - r.top] : [x, y]
  }
  const zoom = useCallback(
    (f: number, x: number, y: number) =>
      setCam((c) => {
        const { min, max } = limitsRef.current()
        return zoomAt(c, f, x, y, min, max)
      }),
    [setCam],
  )

  // molette (et pincement du pavé tactile) : zoom sous le curseur ; double clic : zoom avant
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const wheel = (e: Event) => {
      const w = e as WheelEvent
      w.preventDefault()
      stop()
      interactRef.current?.()
      const [x, y] = local(w.clientX, w.clientY)
      zoom(Math.exp(-w.deltaY * (w.ctrlKey ? 0.01 : 0.0015)), x, y)
    }
    const dbl = (e: Event) => {
      const m = e as MouseEvent
      stop()
      interactRef.current?.()
      const [x, y] = local(m.clientX, m.clientY)
      zoom(2, x, y)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('dblclick', dbl)
    return () => {
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('dblclick', dbl)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, zoom])

  const onPointerDown = (e: RPointerEvent<Element>) => {
    stop()
    interactRef.current?.()
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType })
    if (pointers.current.size === 1) moved.current = 0
    twist.current = { total: 0, rotating: false }
    // souris : clic droit ou Ctrl / Cmd + glisser = tourner
    const rotateDrag = e.pointerType === 'mouse' && (e.button === 2 || e.ctrlKey || e.metaKey)

    const move = (ev: PointerEvent) => {
      const prev = pointers.current.get(ev.pointerId)
      if (!prev) return
      const pts = [...pointers.current.entries()]
      const dx = ev.clientX - prev.x
      const dy = ev.clientY - prev.y
      if (pts.length >= 2) {
        const o = pts.find(([id]) => id !== ev.pointerId)![1]
        const [m0x, m0y] = local((prev.x + o.x) / 2, (prev.y + o.y) / 2)
        const [m1x, m1y] = local((ev.clientX + o.x) / 2, (ev.clientY + o.y) / 2)
        const d0 = Math.hypot(prev.x - o.x, prev.y - o.y)
        const d1 = Math.hypot(ev.clientX - o.x, ev.clientY - o.y)
        const da = angleDiff(Math.atan2(ev.clientY - o.y, ev.clientX - o.x), Math.atan2(prev.y - o.y, prev.x - o.x))
        const tw = twist.current
        tw.total += da
        if (!tw.rotating && Math.abs(tw.total) > 0.18) tw.rotating = true
        const { min, max } = limitsRef.current()
        setCam((c) => {
          let n = panBy(c, m1x - m0x, m1y - m0y)
          if (d0 > 0) n = zoomAt(n, d1 / d0, m1x, m1y, min, max)
          if (tw.rotating) n = rotateAt(n, sq, da, m1x, m1y)
          return n
        })
      } else if (rotateDrag) {
        const r = ref.current?.getBoundingClientRect()
        if (r) setCam((c) => rotateAt(c, sq, -dx * 0.005, r.width / 2, r.height / 2))
      } else {
        setCam((c) => panBy(c, dx, dy))
      }
      moved.current += Math.abs(dx) + Math.abs(dy)
      pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, type: prev.type })
    }
    const up = (ev: PointerEvent) => {
      const p = pointers.current.get(ev.pointerId)
      pointers.current.delete(ev.pointerId)
      // double appui (doigt) = zoom avant, comme le double clic
      if (p?.type === 'touch' && moved.current < 6 && pointers.current.size === 0) {
        const t = performance.now()
        const l = lastTap.current
        if (l && t - l.t < 320 && Math.hypot(ev.clientX - l.x, ev.clientY - l.y) < 30) {
          const [x, y] = local(ev.clientX, ev.clientY)
          zoom(2, x, y)
          lastTap.current = null
        } else lastTap.current = { t, x: ev.clientX, y: ev.clientY }
      }
      if (pointers.current.size === 0) {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        window.removeEventListener('pointercancel', up)
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  /** Boussole : revient à l'orientation `north` en tournant autour du centre de l'écran (animé). */
  const resetRotation = (from: number, north: number) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    const delta = angleDiff(north, from)
    stop()
    const t0 = performance.now()
    let done = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 320)
      const eased = 1 - Math.pow(1 - k, 3)
      const da = delta * eased - done
      done += da
      setCam((c) => rotateAt(c, sq, da, r.width / 2, r.height / 2))
      anim.current = k < 1 ? requestAnimationFrame(step) : null
    }
    anim.current = requestAnimationFrame(step)
  }

  /**
   * Vol de la caméra jusqu'à `to` (recentrer, aller sur une salle, sur sa position) au lieu d'un saut :
   * le centre glisse, le zoom et la rotation suivent. Un geste sur la carte l'interrompt.
   */
  const flyTo = (from: MapCam, to: MapCam, ms?: number) => {
    const r = ref.current?.getBoundingClientRect()
    stop()
    if (!r || !r.width || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setCam(to)
    // durée selon la distance parcourue à l'écran (comme Google Maps : court pour un petit saut)
    const far = Math.hypot(to.tx - from.tx, to.ty - from.ty) / Math.max(r.width, r.height) + Math.abs(Math.log(to.s / from.s)) + Math.abs(angleDiff(to.a, from.a))
    const dur = ms ?? Math.min(900, 380 + 260 * far)
    const t0 = performance.now()
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur)
      setCam(lerpCam(from, to, sq, easeInOut(k), r.width, r.height))
      anim.current = k < 1 ? requestAnimationFrame(step) : null
    }
    anim.current = requestAnimationFrame(step)
  }

  return {
    onPointerDown,
    flyTo,
    /** une animation de caméra est-elle en cours ? */
    flying: () => anim.current != null,
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    /** vrai si le geste en cours a déplacé la carte (pour ne pas ouvrir une salle en fin de glissé) */
    dragged: () => moved.current > 6,
    resetRotation,
  }
}
