import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowUpRight, Layers, MapPin, Search, X } from 'lucide-react'
import { api } from '../lib/api'
import { ENTRANCES, FLOOR_PLANS, INFO_RT_BOX, PLACEHOLDERS, PLAN_FLOORS, STREET, planFloorOf, planTarget, shortCode, type Box, type PlanFloorId, type PlanRoom } from '../lib/plan'
import { BUILDINGS, floorLong, initials, rowFromStatus } from '../lib/rooms'
import type { BuildingId, FreeRoom, Room, RoomState } from '../lib/types'
import { useFilters, useSlotRange } from '../state/filters'
import { useDesktop, useNow } from '../state/hooks'
import { useSite } from '../state/site'
import { useAuth } from '../state/auth'
import { StatusPill, useToast } from '../components/ui'
import { EntranceGaps, FloorTiles, Pill, RoomPin, SiteArt, Slab } from '../components/PlanArt'
import { Map3D } from './Map3D'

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
        <Map2D floor={floor} info={info} rooms={roomsById} selected={target} onRoom={openRoom} onSoon={soon} freeOf={freeOf} recenter={recenter} desktop={desktop} />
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
        <button className="map-round" onClick={() => setRecenter((n) => n + 1)} aria-label="Recentrer la carte sur le bâtiment">
          <MapPin size={20} />
        </button>
      </div>

      <ul className="map-legend" aria-label="Légende">
        <li className="s-free">Libre</li>
        <li className="s-shared">Partagée</li>
        <li className="s-dnd">Pas dispo</li>
        <li className="s-class">Cours</li>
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
}

function Map2D({ floor, info, rooms, selected, onRoom, onSoon, freeOf, recenter, desktop }: Map2DProps) {
  const ref = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ w: 1000, h: 800 })
  // vue : origine (x, y) en unités du plan et échelle k (pixels par unité)
  const [cam, setCam] = useState({ x: 0, y: 0, k: 0.4 })
  const moved = useRef(0)
  const pointers = useRef(new Map<number, { x: number; y: number }>())

  // cadrages des concepts : C1 (bâtiment entier), C2 (salle choisie, PC), C3 (téléphone)
  const frame = (w: number, h: number, sel: string | null) => {
    const r = sel ? FLOOR_PLANS[floor].rooms.find((x) => x.roomId === sel) : null
    if (r && desktop) {
      const k = 0.5
      return { k, x: r.b[0] + r.b[2] / 2 - (w * 0.446) / k, y: r.b[1] - 300 / k }
    }
    if (w < 640) {
      const k = 0.36
      const cx = r ? r.b[0] + r.b[2] / 2 : 1720
      return { k, x: cx - w / 2 / k, y: 94 - 200 / k }
    }
    const k = Math.min((w - 130) / INFO_RT_BOX[2], (h - 260) / (INFO_RT_BOX[3] + 400))
    return { k, x: 50 - 40 / k - Math.max(0, (w - 130 - INFO_RT_BOX[2] * k) / 2) / k, y: 94 - 200 / k }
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
  // cadrage des concepts quand la taille, l'étage ou la salle choisie change, ou sur « recentrer »
  useEffect(() => {
    setCam(frame(size.w, size.h, selected))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, floor, recenter, size.w, size.h])

  const zoomAt = (f: number, cx: number, cy: number) =>
    setCam((c) => {
      const k = Math.min(Math.max(c.k * f, 0.04), 2.5)
      const r = ref.current!.getBoundingClientRect()
      const px = cx - r.left
      const py = cy - r.top
      return { k, x: c.x + px / c.k - px / k, y: c.y + py / c.k - py / k }
    })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  function down(e: RPointerEvent<SVGSVGElement>) {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 1) moved.current = 0
    const move = (ev: PointerEvent) => {
      const prev = pointers.current.get(ev.pointerId)
      if (!prev) return
      const pts = [...pointers.current.entries()]
      if (pts.length >= 2) {
        const o = pts.find(([id]) => id !== ev.pointerId)![1]
        const d0 = Math.hypot(prev.x - o.x, prev.y - o.y)
        const d1 = Math.hypot(ev.clientX - o.x, ev.clientY - o.y)
        if (d0 > 0) zoomAt(d1 / d0, (ev.clientX + o.x) / 2, (ev.clientY + o.y) / 2)
      } else {
        const dx = ev.clientX - prev.x
        const dy = ev.clientY - prev.y
        setCam((c) => ({ ...c, x: c.x - dx / c.k, y: c.y - dy / c.k }))
      }
      moved.current += Math.abs(ev.clientX - prev.x) + Math.abs(ev.clientY - prev.y)
      pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
    }
    const up = (ev: PointerEvent) => {
      pointers.current.delete(ev.pointerId)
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

  const plan = FLOOR_PLANS[floor]
  const upp = 1 / cam.k
  const top = Math.min(...plan.rooms.map((r) => r.b[1]), ...plan.stairs.map((s) => s[1])) - 6
  const sel = selected ? plan.rooms.find((r) => r.roomId === selected) : null
  const chimie = PLACEHOLDERS.find((p) => p.id === 'CHIMIE')!
  const gea = PLACEHOLDERS.find((p) => p.id === 'GEA')!
  const vb: Box = [cam.x, cam.y, size.w / cam.k, size.h / cam.k]
  // pastilles de département au-dessus des ailes, jamais sous la barre de recherche
  const pillY = Math.max(top - 27 * upp, cam.y + (size.w < 640 ? 150 : 105) * upp)

  return (
    <div className="map-canvas">
      <svg ref={ref} className="map-svg" viewBox={vb.join(' ')} onPointerDown={down} role="group" aria-label={`Plan du ${floorLong(floor)}, bâtiment Info / R&T`}>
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
        <FloorTiles plan={plan} looks={info} rooms={rooms} selected={selected} onRoom={onRoom} dragged={() => moved.current > 6} />
        <Pill x={Math.max(620, cam.x + 70 * upp)} y={pillY} upp={upp} cls="b-rt" text={`R&T · ${freeOf(floor, 'RT')} libre${freeOf(floor, 'RT') > 1 ? 's' : ''}`} />
        <Pill x={Math.min(2060, cam.x + (size.w - 70) / cam.k)} y={pillY} upp={upp} cls="b-info" text={`Info · ${freeOf(floor, 'INFO')} libre${freeOf(floor, 'INFO') > 1 ? 's' : ''}`} />
        <g role="button" tabIndex={0} onClick={() => onSoon('Chimie')} className="pa-pill-btn">
          <Pill x={chimie.at[0]} y={chimie.at[1] + 40} upp={upp} cls="b-chimie" text="Chimie · plan à venir" />
        </g>
        <g role="button" tabIndex={0} onClick={() => onSoon('GEA')} className="pa-pill-btn">
          <Pill x={gea.at[0]} y={gea.at[1]} upp={upp} cls="b-gea" text="GEA · plan à venir" />
        </g>
        {ENTRANCES[floor].map((e, k) => (
          <Pill key={k} x={(e.x1 + e.x2) / 2} y={e.y + 26 * upp} upp={upp} cls="is-entrance" text="↑ Entrée" />
        ))}
        {sel && <RoomPin x={sel.b[0] + sel.b[2] / 2} y={sel.b[1] + 4} upp={upp} />}
      </svg>
    </div>
  )
}
