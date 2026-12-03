import { useEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { BIKE_SHELTER, ENTRANCES, FLOOR_PLANS, INFO_RT_CENTER, PLACEHOLDERS, envelopePath, shortCode, type PlanFloorId, type PlanRoom } from '../lib/plan'
import type { Room } from '../lib/types'
import { AccessIcon, BikeIcon, EntranceGaps, FloorTiles, Pill, RoomPin, SiteArt, Slab, tileShape } from '../components/PlanArt'
import type { MapLoc, RoomInfo } from './MapView'
import { OffMapArrow, arrowInsets, arrowSpot } from '../components/OffMapArrow'
import { useMapGestures } from '../state/mapGestures'
import { angleDiff, camAt, panBy } from '../lib/mapCamera'
import { useMapFollow } from '../state/mapFollow'
import { MeAccuracy, MeMarker, screenHeading } from '../components/MeMarker'
import { MapCompass } from '../components/MapCompass'

/*
 * Carte 3D « isométrique à plat » (concepts C4 à C6) : une rotation (25° au départ, réglable à deux doigts ou au clic droit)
 * puis un écrasement vertical de 0,55, les volumes étant obtenus en empilant la même forme décalée de 2 px.
 * Fermé : le bâtiment en volume ; on le touche pour entrer au RDC, puis le sélecteur change d'étage.
 * Seules les salles suivies (libres, partagées, occupées, en cours) sont en relief.
 */

const ANGLE0 = (25 * Math.PI) / 180
const SQ = 0.55
/** matrice de la vue pour un angle donné */
const mat = (a: number) => ({ A: Math.cos(a), C: -Math.sin(a), B: SQ * Math.sin(a), D: SQ * Math.cos(a) })
const H_BUILDING = 84
const H_ROOM = 10
const H_CHIMIE = 40
const H_SLAB = 16
/** salle sur laquelle on centre un étage ouvert quand aucune n'est choisie (cadrage des concepts) */
const FOCUS: Record<PlanFloorId, string | null> = { 0: 'INFO-017', 1: 'RT-108', 2: null }

interface Props {
  floor: PlanFloorId
  setFloor: (f: PlanFloorId) => void
  open: boolean
  setOpen: (o: boolean) => void
  info: Map<string, RoomInfo>
  rooms: Map<string, Room>
  selected: string | null
  onRoom: (r: PlanRoom) => void
  onSoon: (label: string) => void
  freeOn: (f: PlanFloorId) => number
  recenter: number
  desktop: boolean
  loc: MapLoc
}

interface Cam {
  s: number
  tx: number
  ty: number
  /** angle de rotation de la vue (radians) */
  a: number
}

export function Map3D({ floor, open, setOpen, info, rooms, selected, onRoom, onSoon, freeOn, recenter, desktop, loc }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 }) // mesurée par le ResizeObserver
  const [cam, setCam] = useState<Cam>({ s: 0.25, tx: 0, ty: 0, a: ANGLE0 })
  const { A, B, C, D } = mat(cam.a)

  const iso = (x: number, y: number, c: Cam = cam): [number, number] => {
    const m = mat(c.a)
    return [m.A * c.s * x + m.C * c.s * y + c.tx, m.B * c.s * x + m.D * c.s * y + c.ty]
  }

  /** cadrage des concepts, à l'angle de départ (ou à l'angle `a` : on garde la rotation pour aller sur une salle) */
  const frame = (w: number, h: number, a = ANGLE0): Cam => {
    const { A, B, C, D } = mat(a)
    if (!open) {
      // vue d'ensemble (C4) : le bâtiment occupe un peu plus de la moitié de la largeur
      const mobile = w < 640
      const s = Math.min(0.32, (w * (mobile ? 0.62 : 0.57)) / 2604)
      const [cx, cy] = INFO_RT_CENTER
      return { s, a, tx: w * (mobile ? 0.5 : 0.47) - (A * cx + C * cy) * s, ty: h * (mobile ? 0.46 : 0.38) - (B * cx + D * cy) * s }
    }
    // étage ouvert (C5, C6) : zoom sur la salle choisie, sinon sur la salle de référence
    const s = w < 640 ? 0.3 : 0.42
    const id = selected ?? FOCUS[floor]
    const r = id ? FLOOR_PLANS[floor].rooms.find((x) => x.roomId === id) : null
    const [fx, fy] = r ? [r.b[0] + r.b[2] / 2, r.b[1] + r.b[3] / 2] : INFO_RT_CENTER
    return { s, a, tx: w * 0.45 - (A * fx + C * fy) * s, ty: h * 0.4 - (B * fx + D * fy) * s }
  }

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const b = el.getBoundingClientRect()
      if (b.width && b.height) setSize((o) => (o.w === b.width && o.h === b.height ? o : { w: b.width, h: b.height }))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // une salle choisie ouvre son étage
  useEffect(() => {
    if (selected) setOpen(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected])
  // recadrage à l'ouverture / fermeture du bâtiment, sur une salle choisie ou sur « recentrer » —
  // pas quand on change d'étage : la caméra reste où elle est
  // (changer de taille d'écran, par exemple la barre d'adresse du téléphone, garde le centre de l'écran)
  const shown = useRef<{ w: number; h: number } | null>(null)
  const last = useRef({ open, recenter })
  useEffect(() => {
    if (!shown.current) return
    const reframe = last.current.open !== open || last.current.recenter !== recenter
    last.current = { open, recenter }
    // vol de la caméra : ouvrir / fermer le bâtiment et « recentrer » reviennent à l'angle de départ ; aller sur
    // une salle garde la rotation et le zoom s'il est déjà assez proche ; fermer la fiche ne bouge rien
    if (reframe) gestures.flyTo(cam, frame(size.w, size.h))
    else if (selected && open) {
      const f = frame(size.w, size.h, cam.a)
      gestures.flyTo(cam, cam.s > f.s ? zoomKeep(f, cam.s) : f)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selected, recenter])
  useEffect(() => {
    if (!size.w || !size.h) return // pas encore mesurée
    const prev = shown.current
    shown.current = { w: size.w, h: size.h }
    if (!prev) setCam(frame(size.w, size.h))
    else setCam((c) => panBy(c, (size.w - prev.w) / 2, (size.h - prev.h) / 2))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w, size.h])

  // Gestes comme Google Maps (un doigt déplace, deux doigts zooment et tournent, molette, double clic…).
  // Dézoom limité à 80 % du cadrage de départ : les hauteurs sont en pixels d'écran, un plan trop petit
  // sous des volumes de hauteur fixe déformerait les bâtiments (trop hauts pour leur emprise).
  const gestures = useMapGestures({ ref, sq: SQ, setCam, limits: () => ({ min: frame(size.w, size.h).s * 0.8, max: 1.6 }), onInteract: loc.onInteract })
  const dragged = gestures.dragged
  /** même cadrage que `f` (salle au même endroit de l'écran) mais à l'échelle s */
  const zoomKeep = (f: Cam, s: number): Cam => {
    const id = selected ?? FOCUS[floor]
    const r = id ? FLOOR_PLANS[floor].rooms.find((x) => x.roomId === id) : null
    if (!r) return f
    const [fx, fy] = [r.b[0] + r.b[2] / 2, r.b[1] + r.b[3] / 2]
    return camAt(SQ, fx, fy, size.w * 0.45, size.h * 0.4, s, f.a)
  }
  useMapFollow({ sq: SQ, cam, setCam, size, me: loc.me, heading: loc.heading, mode: loc.mode, locateTick: loc.locateTick, flyTo: gestures.flyTo, flying: gestures.flying, minScale: 0.35 })

  const M = `matrix(${A * cam.s} ${B * cam.s} ${C * cam.s} ${D * cam.s} ${cam.tx} ${cam.ty})`
  const chimie = PLACEHOLDERS.find((p) => p.id === 'CHIMIE')!
  /** pile de formes décalées de 2 px vers le bas : l'épaisseur d'un volume */
  const stack = (d: string, h: number, cls: string, lift = 0) =>
    Array.from({ length: Math.ceil(h / 2) }, (_, i) => {
      const dy = lift + h - 2 * i
      return (
        <g key={`${cls}${i}`} transform={`translate(0 ${dy})`}>
          <g transform={M}>
            <path d={d} className={cls} />
          </g>
        </g>
      )
    })

  /** Chimie, en volume « plan à venir », bâtiment ouvert ou fermé */
  const chimieVolume = (
    <g
      className="iso-soon"
      role="button"
      tabIndex={0}
      aria-label="Bâtiment Chimie : plan à venir"
      onClick={() => !dragged() && onSoon('Chimie')}
      onKeyDown={(e) => e.key === 'Enter' && onSoon('Chimie')}
    >
      {stack(chimie.d, H_CHIMIE, 'iso-side-chimie', -H_CHIMIE)}
      <g transform={`translate(0 ${-H_CHIMIE})`}>
        <g transform={M}>
          <path d={chimie.d} className="pa-soon b-chimie" />
        </g>
      </g>
    </g>
  )
  const chimiePill = (() => {
    const [x, y] = iso(chimie.at[0], chimie.at[1] + 160)
    return (
      <g role="button" className="pa-pill-btn" onClick={() => !dragged() && onSoon('Chimie')}>
        <Pill x={x} y={y - H_CHIMIE} cls="b-chimie" text="Chimie · plan à venir" />
      </g>
    )
  })()
  /** GEA, en volume « plan à venir », à sa vraie place (~400 m à l'ouest) */
  const gea = PLACEHOLDERS.find((p) => p.id === 'GEA')!
  const geaVolume = (
    <g className="iso-soon" role="button" tabIndex={0} aria-label="Bâtiment GEA : plan à venir" onClick={() => !dragged() && onSoon('GEA')} onKeyDown={(e) => e.key === 'Enter' && onSoon('GEA')}>
      {stack(gea.d, H_CHIMIE, 'iso-side-gea', -H_CHIMIE)}
      <g transform={`translate(0 ${-H_CHIMIE})`}>
        <g transform={M}>
          <path d={gea.d} className="pa-soon b-gea" />
        </g>
      </g>
    </g>
  )
  const [geaX, geaY] = iso(gea.at[0], gea.at[1])
  const geaPill = (
    <g role="button" className="pa-pill-btn" onClick={() => !dragged() && onSoon('GEA')}>
      <Pill x={geaX} y={geaY - H_CHIMIE} cls="b-gea" text="GEA · plan à venir" />
    </g>
  )
  const geaSpot = size.w ? arrowSpot(geaX, geaY - H_CHIMIE, size.w, size.h, arrowInsets(desktop)) : null
  // ordre de dessin selon l'angle de vue : Chimie devant ou derrière l'étage ouvert
  const chimieInFront = iso(chimie.at[0], chimie.at[1])[1] > iso(INFO_RT_CENTER[0], INFO_RT_CENTER[1])[1]

  const totalFree = freeOn(0) + freeOn(1) + freeOn(2)
  const plan = FLOOR_PLANS[floor]
  const label = floor === 0 ? 'RDC' : floor === 1 ? '1er' : '2e'

  return (
    <div className="map-canvas map-iso" ref={ref} onPointerDown={gestures.onPointerDown} onContextMenu={gestures.onContextMenu}>
      <MapCompass offset={angleDiff(cam.a, ANGLE0)} onReset={() => gestures.resetRotation(cam.a, ANGLE0)} />
      <svg className="map-svg" width={size.w} height={size.h} role="group" aria-label={open ? `Bâtiment Info / R&T, ${label} en 3D` : "Vue d'ensemble 3D du site"}>
        <g transform={M}>
          <SiteArt chimie={false} bikeIcon={false} />
          {loc.me && <MeAccuracy x={loc.me.x} y={loc.me.y} r={loc.me.acc} />}
        </g>
        {(() => {
          // pictogramme de l'abri à vélos, à plat sur l'écran (pas déformé par la vue)
          const [x, y] = iso(BIKE_SHELTER.center[0], BIKE_SHELTER.center[1])
          return <BikeIcon cx={x} cy={y} size={Math.max(9, BIKE_SHELTER.size * cam.s * 0.55)} />
        })()}

        {geaVolume}
        {geaPill}
        {!open ? (
          <>
            {chimieVolume}
            {/* bâtiment Info / R&T fermé */}
            <g className="iso-building" role="button" tabIndex={0} aria-label="Entrer dans le bâtiment Info / R&T" onClick={() => !dragged() && setOpen(true)} onKeyDown={(e) => e.key === 'Enter' && setOpen(true)}>
              {stack(envelopePath(0), H_BUILDING, 'iso-side', -H_BUILDING)}
              {[28, 56].map((dy) => (
                <g key={dy} transform={`translate(0 ${-H_BUILDING + dy})`}>
                  <g transform={M}>
                    <path d={envelopePath(0)} className="iso-floorline" />
                  </g>
                </g>
              ))}
              <g transform={`translate(0 ${-H_BUILDING})`}>
                <g transform={M}>
                  <path d={envelopePath(0)} className="pa-slab" />
                </g>
              </g>
            </g>
            {chimiePill}
          </>
        ) : (
          <>
            {!chimieInFront && chimieVolume}
            {stack(envelopePath(floor), H_SLAB, 'iso-side', 0)}
            <g transform={M}>
              <Slab floor={floor} shadow={false} />
              {/* ouverture des entrées : ~9 px à l'écran quel que soit l'angle (une unité du plan selon y mesure
                  s·√(C²+D²) à l'écran, jamais nul — diviser par D seul l'étirait à l'infini vers 90°) */}
              <EntranceGaps floor={floor} gap={9 / (cam.s * Math.hypot(C, D))} />
              <FloorTiles plan={plan} looks={info} rooms={rooms} selected={selected} labels={false} skipTracked onRoom={onRoom} dragged={dragged} />
            </g>
            {plan.rooms
              .filter((r) => r.roomId)
              .map((r) => ({ r, depth: iso(r.b[0] + r.b[2] / 2, r.b[1] + r.b[3] / 2)[1] }))
              .sort((p, q) => p.depth - q.depth)
              .map(({ r }) => {
                const st = info.get(r.roomId!)?.state ?? 'class'
                const isSel = r.roomId === selected
                const click = () => !dragged() && onRoom(r)
                return (
                  <g key={r.key} className={`iso-room s-${st}`}>
                    {Array.from({ length: H_ROOM / 2 }, (_, k) => (
                      <g key={k} transform={`translate(0 ${-2 * k})`}>
                        <g transform={M}>{tileShape(r, { className: 'iso-room-side' })}</g>
                      </g>
                    ))}
                    <g transform={`translate(0 ${-H_ROOM})`}>
                      <g transform={M}>
                        {tileShape(r, {
                          className: `pa-room is-tracked s-${st} ${isSel ? 'is-selected' : ''}`,
                          role: 'button',
                          tabIndex: 0,
                          'aria-label': `Salle ${r.roomId}`,
                          onClick: click,
                          onKeyDown: (e: { key: string }) => e.key === 'Enter' && onRoom(r),
                        })}
                      </g>
                    </g>
                  </g>
                )
              })}
            {chimieInFront && chimieVolume}
            {chimiePill}
            {ENTRANCES[floor].map((e, k) => {
              const [cx, cy] = iso((e.x1 + e.x2) / 2, e.y)
              return <Pill key={`e${k}`} x={cx} y={cy + H_SLAB + 18} cls="is-entrance" text="↑ Entrée" />
            })}
            {plan.lifts.map(([x, y, w, h], i) => {
              const [cx, cy] = iso(x + w / 2, y + h / 2)
              return <AccessIcon key={i} cx={cx} cy={cy} size={Math.max(9, Math.min(w, h) * cam.s * 0.7)} />
            })}
            {plan.rooms
              .filter((r) => r.roomId)
              .map((r) => {
                const [cx, cy] = iso(r.b[0] + r.b[2] / 2, r.b[1] + r.b[3] / 2)
                const st = info.get(r.roomId!)?.state ?? 'class'
                const isSel = r.roomId === selected
                return (
                  <g key={r.key} role="button" className="pa-pill-btn" onClick={() => !dragged() && onRoom(r)}>
                    <Pill x={cx} y={cy - H_ROOM} cls={`is-room s-${st} ${isSel ? 'is-sel' : ''}`} text={shortCode(r.roomId!, rooms.get(r.roomId!)?.label)} size={13} font="display" />
                  </g>
                )
              })}
            {(() => {
              const r = selected ? plan.rooms.find((x) => x.roomId === selected) : null
              if (!r) return null
              const [cx, cy] = iso(r.b[0] + r.b[2] / 2, r.b[1] + r.b[3] / 2)
              return <RoomPin x={cx} y={cy - H_ROOM - 16} big />
            })()}
          </>
        )}
        {loc.me &&
          (() => {
            const [mx, my] = iso(loc.me.x, loc.me.y)
            return <MeMarker x={mx} y={my} angle={loc.heading != null ? screenHeading(cam, SQ, loc.me.x, loc.me.y, loc.heading) : null} />
          })()}
      </svg>

      {!open ? (
        <>
          {(() => {
            const [x, y] = iso(1330, 94)
            return (
              <button className="iso-card" style={{ left: x, top: y - H_BUILDING - 6 }} onClick={() => setOpen(true)}>
                <span className="iso-card-title">Info / R&amp;T</span>
                <span className="iso-card-sub">
                  {totalFree} salle{totalFree > 1 ? 's' : ''} libre{totalFree > 1 ? 's' : ''} · 3 étages
                </span>
                <span className="iso-card-cta">Toucher pour entrer</span>
              </button>
            )
          })()}
        </>
      ) : (
        <div className="map-chips">
          <button className="map-chip" onClick={() => setOpen(false)}>
            <ArrowLeft size={14} aria-hidden /> Bâtiment
          </button>
          <span className="map-chip is-ink">
            Info / R&amp;T · {label} · {freeOn(floor)} libre{freeOn(floor) > 1 ? 's' : ''}
          </span>
        </div>
      )}
      {geaSpot && <OffMapArrow spot={geaSpot} label="GEA" cls="b-gea" onClick={() => gestures.flyTo(cam, camAt(SQ, gea.at[0], gea.at[1], size.w / 2, size.h / 2, cam.s, cam.a))} />}
    </div>
  )
}
