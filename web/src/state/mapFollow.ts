import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { angleDiff, camAt, project, type MapCam } from '../lib/mapCamera'
import type { MyFix } from './locate'

export type LocMode = 'off' | 'on' | 'follow'

/**
 * Caméra et position, comme Google Maps :
 *  - « me localiser » (locateTick augmente) : vol jusqu'à ma position dès qu'elle est connue ;
 *  - mode boussole (« follow ») : la carte tourne avec le téléphone (la direction où il pointe en haut de
 *    l'écran) et suit ma position, en douceur. Toucher la carte quitte ce mode (voir onInteract).
 */
export function useMapFollow(p: {
  sq: number
  cam: MapCam
  setCam: Dispatch<SetStateAction<MapCam>>
  size: { w: number; h: number }
  me: MyFix | null
  heading: number | null
  mode: LocMode
  locateTick: number
  flyTo: (from: MapCam, to: MapCam) => void
  flying: () => boolean
  /** échelle minimale quand on vole jusqu'à soi (assez près pour voir les salles) */
  minScale: number
}) {
  const camRef = useRef(p.cam)
  camRef.current = p.cam
  const live = useRef(p)
  live.current = p

  // vol jusqu'à ma position, une fois par appui sur « me localiser »
  const pending = useRef(false)
  useEffect(() => {
    if (p.locateTick > 0) pending.current = true
  }, [p.locateTick])
  useEffect(() => {
    const { me, size, sq, minScale, mode, heading } = p
    if (!pending.current || !me || !me.onSite || !size.w) return
    pending.current = false
    const c = camRef.current
    const a = mode === 'follow' && heading != null ? (-heading * Math.PI) / 180 : c.a
    p.flyTo(c, camAt(sq, me.x, me.y, size.w / 2, size.h / 2, Math.max(c.s, minScale), a))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.locateTick, p.me, p.size.w])

  // mode boussole : à chaque image, la carte rattrape une partie de l'écart (cap et position)
  useEffect(() => {
    if (p.mode !== 'follow') return
    let raf = 0
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const { me, heading, size, sq, setCam, flying } = live.current
      if (!me || !me.onSite || !size.w || flying()) return
      const c = camRef.current
      const ta = heading != null ? (-heading * Math.PI) / 180 : c.a
      const da = angleDiff(ta, c.a)
      const [px, py] = project(c, sq, me.x, me.y)
      const dx = size.w / 2 - px
      const dy = size.h / 2 - py
      if (Math.abs(da) < 0.002 && Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return
      setCam(camAt(sq, me.x, me.y, px + dx * 0.14, py + dy * 0.14, c.s, c.a + da * 0.14))
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [p.mode])
}
