import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink } from 'react-router-dom'
import { AlertCircle, CalendarDays, CircleCheck, GraduationCap, List, Map, User, WifiOff, X } from 'lucide-react'
import type { RoomState } from '../lib/types'
import { BUILDINGS, initials, placeShort, type RowView, type Segment } from '../lib/rooms'
import { fmtTime } from '../lib/time'

export function StatusPill({ state, label, dot = true }: { state: RoomState; label: string; dot?: boolean }) {
  return (
    <span className={`pill s-${state}`}>
      {dot && <span className="dot" aria-hidden />}
      {label}
    </span>
  )
}

export function RoomRow({ row, current, to }: { row: RowView; current?: boolean; to?: string }) {
  return (
    <li>
      <Link
        to={to ?? `/salle/${encodeURIComponent(row.roomId)}`}
        className={`room-row s-${row.state} ${row.state === 'class' ? 'is-class' : ''}`}
        aria-current={current ? 'page' : undefined}
      >
        <span className="bar" aria-hidden />
        <span className="info">
          <span className="t-code">{row.roomId}</span>
          <br />
          <span className="t-caption">{placeShort(row.building, row.floor)}</span>
        </span>
        <span className="status">
          <StatusPill state={row.state} label={row.pill} dot={false} />
          <span className="t-caption">{row.detail}</span>
        </span>
      </Link>
    </li>
  )
}

/** Formes géométriques décoratives des cartes « héros ». */
export function Shapes({ variant = 'home' }: { variant?: 'home' | 'room' | 'auth' | 'presence' }) {
  if (variant === 'room')
    return (
      <>
        <span className="shape circle" style={{ width: 150, height: 150, right: -30, top: -40, background: 'rgb(255 255 255 / .16)' }} />
        <span className="shape square" style={{ width: 34, height: 34, right: 40, bottom: 26, background: 'var(--sq, var(--color-accent-lime))' }} />
      </>
    )
  if (variant === 'presence')
    return <span className="shape circle" style={{ width: 110, height: 110, right: -14, top: 48, background: 'var(--color-building-info)' }} />
  if (variant === 'auth')
    return (
      <>
        <span className="shape circle" style={{ width: 170, height: 170, right: -60, top: -70, background: 'var(--color-accent-lime)' }} />
        <span className="shape circle" style={{ width: 110, height: 110, right: -48, top: 60, background: 'var(--color-building-info)' }} />
        <span className="shape square" style={{ width: 44, height: 44, right: 64, top: 84, background: 'var(--color-building-gea)' }} />
        <span
          className="shape"
          style={{ width: 38, height: 38, right: 132, top: 46, background: 'var(--color-building-rt)', borderRadius: '0 19px 19px 19px' }}
        />
      </>
    )
  return (
    <>
      <span className="shape circle" style={{ width: 170, height: 170, right: -30, top: -46, background: 'var(--color-accent-lime)' }} />
      <span className="shape square" style={{ width: 48, height: 48, right: 106, bottom: 26, background: 'var(--color-building-gea)' }} />
      <span className="shape circle" style={{ width: 130, height: 130, right: -32, bottom: -70, background: 'var(--color-building-info)' }} />
    </>
  )
}

export function Banner({ kind = 'warning', children }: { kind?: 'warning' | 'info' | 'error'; children: ReactNode }) {
  const Icon = kind === 'error' ? WifiOff : kind === 'info' ? CircleCheck : AlertCircle
  return (
    <div className={`banner ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon size={18} aria-hidden />
      <div>{children}</div>
    </div>
  )
}

export function DayPlan({ segments }: { segments: Segment[] }) {
  if (segments.length === 0) return <p className="t-caption">Aucune donnée pour aujourd'hui.</p>
  const cls = (k: Segment['kind']) => (k === 'class' ? 's-class' : k === 'free' ? 's-free' : k === 'open' ? 's-shared' : 's-dnd')
  return (
    <ol className="plan">
      {segments.map((s) => (
        <li key={`${s.kind}-${s.start.getTime()}`} className={`slot k-${s.kind} ${cls(s.kind)} ${s.now ? 'is-now' : ''}`}>
          <span className="hours">
            {fmtTime(s.start)}
            <br />
            {fmtTime(s.end)}
          </span>
          <span className="block">
            {s.label}
            {s.now ? ' · maintenant' : ''}
          </span>
        </li>
      ))}
    </ol>
  )
}

export function Avatars({ names, max = 2, extra = 0 }: { names: string[]; max?: number; extra?: number }) {
  const shown = names.slice(0, max)
  const rest = names.length - shown.length + Math.max(0, extra)
  return (
    <span className="avatars" aria-label={names.join(', ')}>
      {shown.map((n, i) => (
        <span key={i} className="avatar">
          {initials(n)}
        </span>
      ))}
      {rest > 0 && <span className="avatar">+{rest}</span>}
    </span>
  )
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const scroller = document.querySelector<HTMLElement>('.app-scroll')
    document.body.style.overflow = 'hidden'
    if (scroller) scroller.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      if (scroller) scroller.style.overflow = ''
      prev?.focus()
    }
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
        <div className="grabber" aria-hidden />
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <h2 className="t-h2">{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </>,
    document.body,
  )
}

export function TabBar() {
  const tabs = [
    { to: '/', label: 'Salles', Icon: List, end: true },
    { to: '/carte', label: 'Carte', Icon: Map, end: false },
    { to: '/edt', label: 'EDT', Icon: CalendarDays, end: false },
    { to: '/profs', label: 'Profs', Icon: GraduationCap, end: false },
    { to: '/moi', label: 'Moi', Icon: User, end: false },
  ]
  return (
    <nav className="tabbar" aria-label="Navigation principale">
      {tabs.map(({ to, label, Icon, end }) => (
        <NavLink key={to} to={to} end={end} className={({ isActive }) => (isActive ? 'active' : '')} aria-label={label}>
          <Icon size={22} aria-hidden />
          <span className="label">{label}</span>
        </NavLink>
      ))}
    </nav>
  )
}

export const buildingClass = (b: keyof typeof BUILDINGS) => BUILDINGS[b].cls

// ---------- Toast ----------
const ToastCtx = createContext<(msg: string) => void>(() => {})
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const show = useCallback((m: string) => {
    setMsg(m)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setMsg(null), 3500)
  }, [])
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </ToastCtx.Provider>
  )
}
export const useToast = () => useContext(ToastCtx)
