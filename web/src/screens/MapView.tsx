import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowUpRight, Compass, Layers, LocateFixed, MapPin, Search, X } from 'lucide-react'
import { api } from '../lib/api'
import { ENTRANCES, FLOOR_PLANS, INFO_RT_BOX, PLACEHOLDERS, PLAN_FLOORS, STREET, planFloorOf, planTarget, shortCode, type PlanFloorId, type PlanRoom } from '../lib/plan'
import { BUILDINGS, floorLong, initials, rowFromStatus } from '../lib/rooms'
import type { BuildingId, FreeRoom, Room, RoomState } from '../lib/types'
import { useFilters, useSlotRange } from '../state/filters'
import { useDesktop, useNow } from '../state/hooks'
import { useSite } from '../state/site'
import { useAuth } from '../state/auth'
import { StatusPill, useToast } from '../components/ui'
import { EntranceGaps, FloorTiles, Pill, RoomPin, SiteArt, Slab } from '../components/PlanArt'
import { Map3D } from './Map3D'
import { MapCompass } from '../components/MapCompass'
import { OffMapArrow, arrowInsets, arrowSpot } from '../components/OffMapArrow'
import { useMapGestures } from '../state/mapGestures'
import { angleDiff, camAt, panBy, project, svgMatrix, type MapCam } from '../lib/mapCamera'
import { askCompass, useMyLocation, type MyFix } from '../state/locate'
import { useMapFollow, type LocMode } from '../state/mapFollow'
import { MeAccuracy, MeMarker, screenHeading } from '../components/MeMarker'
import { distanceToSite } from '../lib/geo'

type View = '2d' | '3d'
export const FLOOR_LABEL: Record<PlanFloorId, string> = { 0: 'RDC', 1: '1er', 2: '2e' }

export interface RoomInfo {
  state: RoomState
  pill: string
  detail: string
}

/** Écrans C1–C3 (carte 2D) et C4–C6 (carte 3D isométrique) des concepts Figma. */
export function MapView() {
  const desktop = useDesktop()
  const navigate = useNavigate()
  const toast = useToast()
  const { id: routeId } = useParams()
  const now = useNow()
  const { data, online, roomsById } = useSite()
  const { slot } = useFilters()
  const { from, to } = useSlotRange(now)
  const [view, setView] = useState<View>('2d')
  const [picked, setPicked] = useState<string | null>(routeId ?? null)
  const selected = desktop ? (routeId ?? null) : picked
  const target = selected ? planTarget(selected) : null
  const [floor, setFloor] = useState<PlanFloorId>(() => (target && planFloorOf(target)) || 0)
  const [other, setOther] = useState<PlanRoom | null>(null)
  const [free, setFree] = useState<FreeRoom[] | null>(null)
  const [recenter, setRecenter] = useState(0)
  // 3D : bâtiment fermé (vue d'ensemble) ou ouvert sur un étage
  const [open3d, setOpen3d] = useState(false)
  // « me localiser » (téléphone) : éteint, position affichée, ou boussole (la carte tourne avec le téléphone)
  const [locMode, setLocMode] = useState<LocMode>('off')
  const [locateTick, setLocateTick] = useState(0)
  const { fix, heading, error: locError } = useMyLocation(locMode !== 'off')
  const me = fix?.onSite ? fix : null
  const warned = useRef(false)
  useEffect(() => {
    if (locMode === 'off') {
      warned.current = false
      return
    }
    if (locError) {
      toast(locError === 'denied' ? 'Localisation refusée : autorise-la dans les réglages du navigateur pour te voir sur la carte.' : 'Position introuvable pour le moment.')
      setLocMode('off')
      return
    }
    if (fix && !fix.onSite && !warned.current) {
      warned.current = true
      const km = distanceToSite(fix.x, fix.y) / 1000
      toast(`Tu es à ${km < 10 ? km.toFixed(1).replace('.', ',') : Math.round(km)} km du site : ta position s'affichera une fois sur place.`)
      setRecenter((n) => n + 1)
    }
  }, [locMode, locError, fix, toast])

  function onLocate() {
    if (locMode === 'off') {
      // iOS : l'accès à la boussole se demande pendant l'appui, avant tout le reste
      void askCompass()
      setLocMode('on')
      setLocateTick((n) => n + 1)
    } else if (locMode === 'on') {
      if (heading != null) setLocMode('follow')
      setLocateTick((n) => n + 1)
    } else setLocMode('on')
  }
  // toucher la carte en mode boussole revient au simple affichage de la position
  const onInteract = () => setLocMode((m) => (m === 'follow' ? 'on' : m))
  const loc = { me, heading, mode: locMode, locateTick, onInteract }

  useEffect(() => {
    if (slot.mode !== 'later' || !online) return setFree(null)
    let cancelled = false
    api.freeRooms(from, to).then((r) => !cancelled && setFree(r)).catch(() => !cancelled && setFree(null))
    return () => {
      cancelled = true
    }
  }, [slot.mode, from, to, online])

  useEffect(() => {
    const f = target ? planFloorOf(target) : null
    if (f != null) setFloor(f)
  }, [target])

  const info = useMemo(() => {
    const m = new Map<string, RoomInfo>()
    if (!data) return m
    if (slot.mode === 'later' && free) {
      for (const r of data.rooms) if (r.bookable) m.set(r.id, { state: 'class', pill: 'Pas dispo', detail: 'Pas libre sur tout le créneau' })
      for (const f of free) m.set(f.room_id, { state: f.people > 0 ? 'shared' : 'free', pill: f.people > 0 ? 'Partagée' : 'Libre', detail: 'Libre sur le créneau choisi' })
      return m
    }
    for (const s of data.statuses) {
      const row = rowFromStatus(s, data.live, data.reports, now)
      m.set(s.room_id, { state: row.state, pill: row.pill, detail: row.detail })
    }
    return m
  }, [data, free, slot.mode, now])

  const isFree = (id: string | null) => !!id && ['free', 'shared'].includes(info.get(id)?.state ?? '')
  const freeOn = (f: PlanFloorId) => FLOOR_PLANS[f].rooms.filter((r) => isFree(r.roomId)).length
  const freeOf = (f: PlanFloorId, b: BuildingId) => FLOOR_PLANS[f].rooms.filter((r) => isFree(r.roomId) && roomsById.get(r.roomId!)?.building_id === b).length

  function choose(roomId: string) {
    const f = planFloorOf(planTarget(roomId))
    if (f != null) setFloor(f)
    setOther(null)
    if (desktop) navigate(`/carte/${encodeURIComponent(roomId)}`)
    else setPicked(roomId)
  }
  function openRoom(r: PlanRoom) {
    if (r.tech) return
    if (!r.roomId) {
      setOther(r)
      setPicked(null)
      return
    }
    choose(r.roomId)
  }
  const soon = (label: string) => toast(`Le plan du bâtiment ${label} arrive bientôt. En attendant, ses salles sont dans la liste.`)

  const pickedInfo = picked ? info.get(picked) : null
  const pickedRoom = picked ? roomsById.get(picked) : null

  return (
    <main className={`map-screen ${desktop ? 'is-desktop' : 'is-mobile'}`}>
      {view === '2d' ? (
        <Map2D floor={floor} info={info} rooms={roomsById} selected={target} onRoom={openRoom} onSoon={soon} freeOf={freeOf} recenter={recenter} desktop={desktop} loc={loc} />
      ) : (
        <Map3D
          floor={floor}
          setFloor={setFloor}
          open={open3d}
          setOpen={setOpen3d}
          info={info}
          rooms={roomsById}
          selected={target}
          onRoom={openRoom}
          onSoon={soon}
          freeOn={freeOn}
          recenter={recenter}
          desktop={desktop}
          loc={loc}
        />
      )}

      <div className="map-top">
        <SearchBox rooms={roomsById} onPick={choose} />
        <div className="map-switch" role="group" aria-label="Vue de la carte">
          <button aria-pressed={view === '2d'} onClick={() => setView('2d')}>
            2D
          </button>
          <button aria-pressed={view === '3d'} onClick={() => setView('3d')}>
            3D
          </button>
        </div>
      </div>

      <div className="map-side">
        {view === '2d' && <FloorPicker floor={floor} setFloor={setFloor} freeOn={freeOn} icon />}
        {view === '3d' && open3d && <FloorPicker floor={floor} setFloor={setFloor} freeOn={freeOn} lime />}
        {desktop ? (
          <button className="map-round" onClick={() => setRecenter((n) => n + 1)} aria-label="Recentrer la carte sur le bâtiment">
            <MapPin size={20} />
          </button>
        ) : (
          <button
            className={`map-round is-locate is-${locMode}`}
            onClick={onLocate}
            aria-pressed={locMode !== 'off'}
            aria-label={locMode === 'off' ? 'Me localiser' : locMode === 'on' ? 'Suivre la direction du téléphone' : 'Arrêter de suivre la direction du téléphone'}
          >
            {locMode === 'follow' ? <Compass size={22} /> : <LocateFixed size={21} />}
          </button>
        )}
      </div>

      <ul className="map-legend" aria-label="Légende">
        <li className="s-free">Libre</li>
        <li className="s-shared">Partagée</li>
        <li className="s-dnd">Pris</li>
        <li className="s-occupied">Signalée</li>
        <li className="k-wc">WC</li>
      </ul>

      {!desktop && picked && (
        <div className="map-card" role="dialog" aria-label={`Salle ${picked}`}>
          <button className="map-card-close" onClick={() => setPicked(null)} aria-label="Fermer">
            <X size={18} />
          </button>
          <span className="t-code-xl">{picked}</span>
          <span className="t-caption">
            {pickedRoom ? `${BUILDINGS[pickedRoom.building_id].name} · ${floorLong(pickedRoom.floor ?? planFloorOf(planTarget(pickedRoom.id)))}` : ''}
          </span>
          {pickedInfo && (
            <div className="row gap-8">
              <StatusPill state={pickedInfo.state} label={pickedInfo.pill} />
              <span className="t-caption">{pickedInfo.detail}</span>
            </div>
          )}
          <Link to={`/salle/${encodeURIComponent(picked)}`} className="btn btn-primary block">
            Voir la salle <ArrowUpRight size={18} aria-hidden />
          </Link>
        </div>
      )}
      {other && (
        <div className="map-card" role="dialog" aria-label={other.name ?? 'Local'}>
          <button className="map-card-close" onClick={() => setOther(null)} aria-label="Fermer">
            <X size={18} />
          </button>
          <span className="t-strong">{other.name ?? 'Salle sans numéro connu'}</span>
          <span className="t-caption">
            {other.name ? "Pas une salle de cours : on ne la réserve pas dans l'appli." : "Numéro pas encore relevé : elle n'est pas suivie dans l'appli."}
          </span>
        </div>
      )}
    </main>
  )
}

/** Sélecteur d'étage vertical (2e, 1er, RDC). */
export function FloorPicker({ floor, setFloor, freeOn, icon, lime }: { floor: PlanFloorId | null; setFloor: (f: PlanFloorId) => void; freeOn: (f: PlanFloorId) => number; icon?: boolean; lime?: boolean }) {
  return (
    <div className={`map-floors ${lime ? 'is-lime' : ''}`} role="group" aria-label="Étage">
      {icon && <Layers size={18} aria-hidden />}
      {PLAN_FLOORS.slice()
        .reverse()
        .map((f) => (
          <button key={f} aria-pressed={floor === f} onClick={() => setFloor(f)} aria-label={`${floorLong(f)}, ${freeOn(f)} salles libres`}>
            {FLOOR_LABEL[f]}
          </button>
        ))}
    </div>
  )
}

/** « Chercher une salle » : salles présentes sur les plans, choisies au clavier ou à la souris. */
function SearchBox({ rooms, onPick }: { rooms: Map<string, Room>; onPick: (id: string) => void }) {
  const { profile } = useAuth()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const all = useMemo(() => {
    const ids = new Set<string>()
    for (const f of PLAN_FLOORS) for (const r of FLOOR_PLANS[f].rooms) if (r.roomId) ids.add(r.roomId)
    return [...ids].sort()
  }, [])
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const hits = q.trim() ? all.filter((id) => norm(id + ' ' + shortCode(id, rooms.get(id)?.label)).includes(norm(q))).slice(0, 6) : []
  const pick = (id: string) => {
    onPick(id)
    setQ('')
    setOpen(false)
  }
  return (
    <div className="map-search">
      <Search size={18} aria-hidden />
      <input
        value={q}
        placeholder="Chercher une salle"
        aria-label="Chercher une salle"
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && hits[0]) pick(hits[0])
        }}
      />
      <Link to="/moi" className="map-avatar" aria-label="Mon compte">
        {profile ? initials(profile.display_name) : '·'}
      </Link>
      {open && hits.length > 0 && (
        <ul className="map-search-list" role="listbox">
          {hits.map((id) => {
            const r = rooms.get(id)
            const f = planFloorOf(id)
            return (
              <li key={id}>
                <button onMouseDown={(e) => e.preventDefault()} onClick={() => pick(id)}>
                  <span className="t-strong">{shortCode(id, r?.label)}</span>
                  <span className="t-caption">
                    {r ? BUILDINGS[r.building_id].short : ''} · {f != null ? FLOOR_LABEL[f] : ''}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// 2D (C1–C3)
// ---------------------------------------------------------------------------

interface Map2DProps {
  floor: PlanFloorId
  info: Map<string, RoomInfo>
  rooms: Map<string, Room>
  selected: string | null
  onRoom: (r: PlanRoom) => void
  onSoon: (label: string) => void
  freeOf: (f: PlanFloorId, b: BuildingId) => number
  recenter: number
  desktop: boolean
  loc: MapLoc
}

/** ma position sur la carte (téléphone), transmise aux vues 2D et 3D */
export interface MapLoc {
  me: MyFix | null
  heading: number | null
  mode: LocMode
  locateTick: number
  onInteract: () => void
}

function Map2D({ floor, info, rooms, selected, onRoom, onSoon, freeOf, recenter, desktop, loc }: Map2DProps) {
  const ref = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 }) // mesurée par le ResizeObserver
  // caméra commune avec la 3D (sans écrasement) : échelle, translation et rotation (0 = nord du plan)
  const [cam, setCam] = useState<MapCam>({ s: 0.4, tx: 0, ty: 0, a: 0 })

  // cadrages des concepts : C1 (bâtiment entier), C2 (salle choisie, PC), C3 (téléphone).
  // (x, y) = point du plan en haut à gauche de l'écran, k = échelle
  const frame = (w: number, h: number, sel: string | null): MapCam => {
    const r = sel ? FLOOR_PLANS[floor].rooms.find((x) => x.roomId === sel) : null
    const cam = (k: number, x: number, y: number): MapCam => ({ s: k, a: 0, tx: -x * k, ty: -y * k })
    if (r && desktop) {
      const k = 0.5
      return cam(k, r.b[0] + r.b[2] / 2 - (w * 0.446) / k, r.b[1] - 300 / k)
    }
    if (w < 640) {
      const k = 0.36
      const cx = r ? r.b[0] + r.b[2] / 2 : 1720
      return cam(k, cx - w / 2 / k, 94 - 200 / k)
    }
    const k = Math.min((w - 130) / INFO_RT_BOX[2], (h - 260) / (INFO_RT_BOX[3] + 400))
    return cam(k, 50 - 40 / k - Math.max(0, (w - 130 - INFO_RT_BOX[2] * k) / 2) / k, 94 - 200 / k)
  }

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const b = el.getBoundingClientRect()
      if (b.width && b.height) setSize((old) => (old.w === b.width && old.h === b.height ? old : { w: b.width, h: b.height }))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // gestes comme Google Maps (déplacer, pincer, tourner à deux doigts, molette, double clic, clic droit)
  const gestures = useMapGestures({ ref, sq: 1, setCam, limits: () => ({ min: 0.04, max: 2.5 }), onInteract: loc.onInteract })

  /**
   * Aller sur une salle sans tout remettre à zéro : on garde la rotation, et le zoom s'il est déjà assez
   * proche ; la salle vient au même endroit de l'écran que dans le cadrage des concepts (au-dessus de la fiche
   * sur téléphone).
   */
  const focus = (w: number, h: number, sel: string): MapCam | null => {
    const r = FLOOR_PLANS[floor].rooms.find((x) => x.roomId === sel)
    if (!r) return null
    const cx = r.b[0] + r.b[2] / 2
    const cy = r.b[1] + r.b[3] / 2
    const fr = frame(w, h, sel)
    const [X, Y] = desktop ? project(fr, 1, cx, cy) : [w / 2, h * 0.36]
    return camAt(1, cx, cy, X, Y, Math.min(Math.max(cam.s, fr.s), 1.2), cam.a)
  }
  // Cadrage des concepts au premier affichage ; vol jusqu'à une salle choisie ou sur « recentrer ». Ailleurs,
  // comme sur Google Maps, la carte reste où on l'a mise : changer d'étage ou de taille d'écran garde le
  // centre de l'écran au même endroit.
  const shown = useRef<{ w: number; h: number } | null>(null)
  const lastRecenter = useRef(recenter)
  useEffect(() => {
    if (!shown.current) return
    const again = lastRecenter.current !== recenter
    lastRecenter.current = recenter
    // fermer la fiche d'une salle ne déplace pas la carte
    const to = again ? frame(size.w, size.h, null) : selected ? focus(size.w, size.h, selected) : null
    if (to) gestures.flyTo(cam, to)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, recenter])
  useEffect(() => {
    if (!size.w || !size.h) return // pas encore mesurée
    const prev = shown.current
    shown.current = { w: size.w, h: size.h }
    if (!prev) setCam(frame(size.w, size.h, selected))
    else setCam((c) => panBy(c, (size.w - prev.w) / 2, (size.h - prev.h) / 2))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w, size.h])

  useMapFollow({ sq: 1, cam, setCam, size, me: loc.me, heading: loc.heading, mode: loc.mode, locateTick: loc.locateTick, flyTo: gestures.flyTo, flying: gestures.flying, minScale: 0.45 })

  const plan = FLOOR_PLANS[floor]
  const upp = 1 / cam.s
  const at = (x: number, y: number) => project(cam, 1, x, y)
  const top = Math.min(...plan.rooms.map((r) => r.b[1]), ...plan.stairs.map((s) => s[1])) - 6
  const sel = selected ? plan.rooms.find((r) => r.roomId === selected) : null
  const chimie = PLACEHOLDERS.find((p) => p.id === 'CHIMIE')!
  const gea = PLACEHOLDERS.find((p) => p.id === 'GEA')!
  const deg = (cam.a * 180) / Math.PI
  // pastilles de département au-dessus des ailes, gardées à l'écran et jamais sous la barre de recherche
  const wingPill = (x: number) => {
    const [px, py] = at(x, top)
    return [Math.min(Math.max(px, 80), size.w - 80), Math.max(py - 27, size.w < 640 ? 150 : 105)] as const
  }
  const [rtX, rtY] = wingPill(620)
  const [infoX, infoY] = wingPill(2060)
  const [chX, chY] = at(chimie.at[0], chimie.at[1] + 40)
  const [geaX, geaY] = at(gea.at[0], gea.at[1])
  // GEA est à ~400 m : hors de l'écran, une flèche au bord pointe vers lui
  const geaSpot = size.w ? arrowSpot(geaX, geaY, size.w, size.h, arrowInsets(desktop)) : null

  return (
    <div className="map-canvas">
      <MapCompass offset={angleDiff(cam.a, 0)} onReset={() => gestures.resetRotation(cam.a, 0)} />
      <svg
        ref={ref}
        className="map-svg"
        width={size.w}
        height={size.h}
        onPointerDown={gestures.onPointerDown}
        onContextMenu={gestures.onContextMenu}
        role="group"
        aria-label={`Plan du ${floorLong(floor)}, bâtiment Info / R&T`}
      >
        {/* le plan (tourne avec la carte) */}
        <g transform={svgMatrix(cam, 1)}>
          <SiteArt onSoon={onSoon} />
          <text
            x={STREET.labelAt[0]}
            y={STREET.labelAt[1]}
            className="pa-street-label"
            transform={`rotate(${STREET.angle} ${STREET.labelAt[0]} ${STREET.labelAt[1]})`}
            style={{ fontSize: 12 * upp }}
          >
            {STREET.label}
          </text>
          <Slab floor={floor} />
          <EntranceGaps floor={floor} gap={9 * upp} />
          <FloorTiles plan={plan} looks={info} rooms={rooms} selected={selected} onRoom={onRoom} dragged={gestures.dragged} textAngle={-deg} />
          {loc.me && <MeAccuracy x={loc.me.x} y={loc.me.y} r={loc.me.acc} />}
        </g>
        {/* étiquettes à l'écran : toujours droites, comme sur Google Maps */}
        <Pill x={rtX} y={rtY} cls="b-rt" text={`R&T · ${freeOf(floor, 'RT')} libre${freeOf(floor, 'RT') > 1 ? 's' : ''}`} />
        <Pill x={infoX} y={infoY} cls="b-info" text={`Info · ${freeOf(floor, 'INFO')} libre${freeOf(floor, 'INFO') > 1 ? 's' : ''}`} />
        <g role="button" tabIndex={0} onClick={() => !gestures.dragged() && onSoon('Chimie')} className="pa-pill-btn">
          <Pill x={chX} y={chY} cls="b-chimie" text="Chimie · plan à venir" />
        </g>
        <g role="button" tabIndex={0} onClick={() => !gestures.dragged() && onSoon('GEA')} className="pa-pill-btn">
          <Pill x={geaX} y={geaY} cls="b-gea" text="GEA · plan à venir" />
        </g>
        {ENTRANCES[floor].map((e, k) => {
          const [ex, ey] = at((e.x1 + e.x2) / 2, e.y)
          return <Pill key={k} x={ex} y={ey + 26} cls="is-entrance" text="↑ Entrée" />
        })}
        {sel &&
          (() => {
            const [px, py] = at(sel.b[0] + sel.b[2] / 2, sel.b[1] + sel.b[3] / 2)
            return <RoomPin x={px} y={py - 6} />
          })()}
        {loc.me &&
          (() => {
            const [mx, my] = at(loc.me.x, loc.me.y)
            return <MeMarker x={mx} y={my} angle={loc.heading != null ? screenHeading(cam, 1, loc.me.x, loc.me.y, loc.heading) : null} />
          })()}
      </svg>
      {geaSpot && <OffMapArrow spot={geaSpot} label="GEA" cls="b-gea" onClick={() => gestures.flyTo(cam, camAt(1, gea.at[0], gea.at[1], size.w / 2, size.h / 2, Math.min(cam.s, (size.w * 0.8) / 3000), cam.a))} />}
    </div>
  )
}
