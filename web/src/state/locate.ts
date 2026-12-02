import { useEffect, useRef, useState } from 'react'
import { geoToPlan, isOnSite, UNITS_PER_M } from '../lib/geo'

/*
 * « Me localiser » sur la carte : position GPS (point bleu et cercle de précision) et orientation du téléphone
 * (cône dans la direction où il pointe), comme Google Maps.
 * En intérieur le GPS est imprécis (souvent 10 à 50 m) et ne donne pas l'étage : le cercle le montre.
 */

export interface MyFix {
  /** point du plan */
  x: number
  y: number
  /** rayon de précision, en unités du plan */
  acc: number
  onSite: boolean
}

type OrientationEventCtor = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> }
type CompassEvent = DeviceOrientationEvent & { webkitCompassHeading?: number }

/**
 * iOS demande l'accès à la boussole, et seulement pendant un appui : à appeler dans le gestionnaire du clic,
 * avant tout `await`.
 */
export function askCompass(): Promise<boolean> {
  const Ctor = (typeof DeviceOrientationEvent !== 'undefined' ? DeviceOrientationEvent : undefined) as OrientationEventCtor | undefined
  if (!Ctor) return Promise.resolve(false)
  if (typeof Ctor.requestPermission !== 'function') return Promise.resolve(true)
  return Ctor.requestPermission()
    .then((r) => r === 'granted')
    .catch(() => false)
}

const screenAngle = () => (typeof screen !== 'undefined' && screen.orientation ? screen.orientation.angle : ((window as Window & { orientation?: number }).orientation ?? 0))

/** Position et cap (degrés, 0 = nord, sens horaire) tant que `active`. */
export function useMyLocation(active: boolean) {
  const [fix, setFix] = useState<MyFix | null>(null)
  const [heading, setHeading] = useState<number | null>(null)
  const [error, setError] = useState<'denied' | 'unavailable' | null>(null)

  useEffect(() => {
    if (!active) {
      setFix(null)
      setError(null)
      return
    }
    if (!('geolocation' in navigator)) {
      setError('unavailable')
      return
    }
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const [x, y] = geoToPlan(p.coords.latitude, p.coords.longitude)
        setError(null)
        setFix({ x, y, acc: p.coords.accuracy * UNITS_PER_M, onSite: isOnSite(x, y) })
      },
      (e) => setError(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 20000 },
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [active])

  // boussole : lissée (les capteurs tremblent) et rafraîchie ~12 fois par seconde au plus, la carte entière
  // se redessinant à chaque changement
  const smooth = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    if (!active) {
      setHeading(null)
      smooth.current = null
      return
    }
    let last = 0
    let shown: number | null = null
    let absolute = false
    const onOrient = (raw: Event) => {
      const e = raw as CompassEvent
      let h: number | null = null
      if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) h = e.webkitCompassHeading // iOS : déjà par rapport au nord
      else if (e.absolute || raw.type === 'deviceorientationabsolute') {
        if (e.alpha == null) return
        absolute = true
        h = 360 - e.alpha
      } else if (absolute) return // un « deviceorientation » relatif après des absolus : on l'ignore
      if (h == null) return
      h = (((h + screenAngle()) % 360) + 360) % 360
      const r = (h * Math.PI) / 180
      const s = smooth.current
      smooth.current = s ? { x: s.x + (Math.sin(r) - s.x) * 0.25, y: s.y + (Math.cos(r) - s.y) * 0.25 } : { x: Math.sin(r), y: Math.cos(r) }
      const now = performance.now()
      if (now - last < 80) return
      const deg = (((Math.atan2(smooth.current.x, smooth.current.y) * 180) / Math.PI) + 360) % 360
      if (shown != null && Math.abs(((deg - shown + 540) % 360) - 180) < 1.5) return
      last = now
      shown = deg
      setHeading(deg)
    }
    window.addEventListener('deviceorientationabsolute', onOrient)
    window.addEventListener('deviceorientation', onOrient)
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrient)
      window.removeEventListener('deviceorientation', onOrient)
    }
  }, [active])

  return { fix, heading, error }
}
