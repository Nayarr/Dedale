import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation, useMatch } from 'react-router-dom'
import { CalendarDays, GraduationCap, House, List, Map, User } from 'lucide-react'
import { Logo } from './components/Logo'
import { AuthProvider, useAuth } from './state/auth'
import { SiteProvider, useSite } from './state/site'
import { FiltersProvider, durationLabel, useFilters } from './state/filters'
import { useDesktop } from './state/hooks'
import { useThemeSync } from './state/theme'
import { TabBar, ToastProvider } from './components/ui'
import { InstallSheet } from './components/InstallSheet'
import { CrashBoundary, useBugQueueFlush } from './components/CrashScreen'
import { SlotSheet } from './components/SlotSheet'
import { Login } from './screens/Login'
import { Home, BuildingChips } from './screens/Home'
import { Accueil } from './screens/Accueil'
import { Room } from './screens/Room'
import { Presence } from './screens/Presence'
import { Me } from './screens/Me'
import { BugReport } from './screens/BugReport'
import { MapView } from './screens/MapView'
import { Teachers } from './screens/Teachers'
import { Teacher } from './screens/Teacher'
import { Edt } from './screens/Edt'
import { Formation } from './screens/Formation'
import { formationLaterKey } from './state/edt'
import { initials } from './lib/rooms'
import { fmtTime } from './lib/time'

export function App() {
  useThemeSync()
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Gate />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}

function Gate() {
  const { ready, session, profile, profileLoaded } = useAuth()
  const uid = session?.user.id
  // « Plus tard » à la première connexion : on ne repropose pas le choix de formation au démarrage
  const [later, setLater] = useState<string | null>(null)
  useEffect(() => {
    const read = () => {
      try {
        setLater(uid && localStorage.getItem(formationLaterKey(uid)) === '1' ? uid : null)
      } catch {
        setLater(uid ?? null)
      }
    }
    read()
    window.addEventListener('sr:formation-later', read)
    return () => window.removeEventListener('sr:formation-later', read)
  }, [uid])
  if (!ready) return <div className="screen" aria-busy="true" />
  if (!session) return <Login />
  // Plus d'écran pseudo : le nom affiché (« Prénom N. ») est calculé par la base à partir de l'e-mail.
  // Première connexion : on demande la formation (BUT, promo, groupe) pour l'emploi du temps.
  const askFormation = profileLoaded && !!profile && !profile.promo_id && later !== uid
  return (
    <SiteProvider>
      <FiltersProvider>{askFormation ? <Formation first /> : <Shell />}</FiltersProvider>
    </SiteProvider>
  )
}

function Shell() {
  const desktop = useDesktop()
  // signalements de bug faits hors ligne
  useBugQueueFlush()
  return (
    <>
      {desktop ? <DesktopLayout /> : <MobileLayout />}
      <InstallSheet />
    </>
  )
}

/*
 * Téléphone : l'appli défile dans un conteneur fixe plein écran, pas dans la page. La page ne défile donc
 * jamais : la barre d'adresse du navigateur ne se replie plus ni ne réapparaît d'un onglet à l'autre (pendant
 * un chargement court, par exemple), et la barre d'onglets reste à la même hauteur partout.
 */
function MobileLayout() {
  const { pathname } = useLocation()
  const withTabs = !pathname.startsWith('/salle/') && pathname !== '/edt/formation' && pathname !== '/moi/bug'
  const scroller = useRef<HTMLDivElement>(null)
  // la carte garde sa vue quand on choisit une salle : une seule « page » pour toutes ses adresses
  const pageKey = pathname.startsWith('/carte') ? '/carte' : pathname
  const dir = usePageDirection(pageKey)
  useLayoutEffect(() => {
    scroller.current?.scrollTo(0, 0)
  }, [pageKey])
  return (
    <>
      <div className="app-scroll" ref={scroller}>
        <div key={pageKey} className={`page ${dir ? `page-in dir-${dir}` : ''}`}>
          <CrashBoundary>
            <Routes>
              <Route path="/" element={<Accueil />} />
              <Route path="/salles" element={<Home />} />
              <Route path="/salle/:id" element={<Room key={pathname} />} />
              <Route path="/presence" element={<Presence />} />
              <Route path="/carte/:id?" element={<MapView />} />
              <Route path="/edt" element={<Edt />} />
              <Route path="/edt/formation" element={<Formation />} />
              <Route path="/profs" element={<Teachers />} />
              <Route path="/profs/:name" element={<Teacher key={pathname} />} />
              <Route path="/moi" element={<Me />} />
              <Route path="/moi/bug" element={<BugReport />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </CrashBoundary>
        </div>
      </div>
      {withTabs && <TabBar />}
    </>
  )
}

/** ordre des onglets (pour glisser vers la gauche ou la droite) et profondeur (fiche = on avance) */
const TAB_ORDER = ['/', '/salles', '/carte', '/edt', '/profs', '/moi']
function pagePlace(path: string): [number, number] {
  const seg = path.split('/').filter(Boolean)
  // fiche d'une salle sous « Salles », présence sous l'accueil
  if (seg[0] === 'salle') return [1, 1]
  if (seg[0] === 'presence') return [0, 1]
  const tab = TAB_ORDER.indexOf(seg[0] ? `/${seg[0]}` : '/')
  return [Math.max(0, tab), seg[0] === 'carte' ? 0 : Math.max(0, seg.length - 1)]
}
/** sens de l'animation d'entrée de la page : null au premier affichage */
function usePageDirection(key: string): 'fwd' | 'back' | 'fade' | null {
  const prev = useRef<string | null>(null)
  const dir = useRef<'fwd' | 'back' | 'fade' | null>(null)
  if (prev.current !== key) {
    if (prev.current == null) dir.current = null
    else {
      const [t0, d0] = pagePlace(prev.current)
      const [t1, d1] = pagePlace(key)
      dir.current = t0 === t1 ? (d1 > d0 ? 'fwd' : d1 < d0 ? 'back' : 'fade') : t1 > t0 ? 'fwd' : 'back'
    }
    prev.current = key
  }
  return dir.current
}

function DesktopLayout() {
  const room = useMatch('/salle/:id')
  const prof = useMatch('/profs/:name')
  const mapRoom = useMatch('/carte/:id')
  const { pathname } = useLocation()
  const detail = room || prof || mapRoom
  return (
    <div className={`desktop ${detail ? '' : 'no-detail'}`}>
      <Sidebar />
      <div className={`desktop-main ${pathname.startsWith('/carte') ? 'is-map' : ''}`}>
        <CrashBoundary key={pathname}>
          <Routes>
            <Route path="/" element={<Accueil />} />
            <Route path="/salles" element={<Home />} />
            <Route path="/salle/:id" element={<Home />} />
            <Route path="/presence" element={<Presence />} />
            {/* une seule route : la carte garde sa vue (2D/3D, zoom) quand on choisit une salle */}
            <Route path="/carte/:id?" element={<MapView />} />
            <Route path="/edt" element={<Edt />} />
            <Route path="/edt/formation" element={<Formation />} />
            <Route path="/profs" element={<Teachers />} />
            <Route path="/profs/:name" element={<Teachers />} />
            <Route path="/moi" element={<Me />} />
            <Route path="/moi/bug" element={<BugReport />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
      </CrashBoundary>
      </div>
      {detail && (
        <aside className="desktop-detail" aria-label={prof ? 'Fiche du prof' : 'Détail de la salle'}>
          <Routes>
            <Route path="/salle/:id" element={<Room key={pathname} />} />
            <Route path="/carte/:id" element={<Room key={pathname} />} />
            <Route path="/profs/:name" element={<Teacher key={pathname} />} />
          </Routes>
        </aside>
      )}
    </div>
  )
}

function Sidebar() {
  const { profile } = useAuth()
  const { myPresence } = useSite()
  const { slot, setSlot, building, setBuilding, floor, setFloor } = useFilters()
  const [sheet, setSheet] = useState(false)
  const nav = [
    { to: '/', label: 'Accueil', Icon: House, end: true },
    { to: '/salles', label: 'Salles', Icon: List, end: false },
    { to: '/carte', label: 'Carte', Icon: Map, end: false },
    { to: '/edt', label: 'Emploi du temps', Icon: CalendarDays, end: false },
    { to: '/profs', label: 'Profs', Icon: GraduationCap, end: false },
    { to: '/moi', label: 'Moi', Icon: User, end: false },
  ]
  const { pathname } = useLocation()
  // les filtres de salles n'ont pas de sens sur les écrans des profs
  // ni sur l'accueil, qui a ses propres widgets
  const roomFilters = !pathname.startsWith('/profs') && !pathname.startsWith('/edt') && pathname !== '/'
  return (
    <aside className="sidebar">
      <div className="row gap-12">
        <Logo size={40} />
        <span>
          <span className="t-code" style={{ fontSize: 18 }}>
            Dédale
          </span>
          <br />
          <span className="t-caption">IUT · site de Vitry</span>
        </span>
      </div>
      <nav className="stack gap-4" aria-label="Navigation principale">
        {nav.map(({ to, label, Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => (isActive || (to === '/salles' && pathname.startsWith('/salle/')) ? 'active' : '')}>
            <Icon size={20} aria-hidden /> {label}
          </NavLink>
        ))}
      </nav>
      {roomFilters && (
        <>
          <div className="stack gap-8">
            <span className="t-caption t-strong">Créneau</span>
            <div className="segmented">
              <button aria-pressed={slot.mode === 'now'} onClick={() => setSlot({ ...slot, mode: 'now' })}>
                Maintenant
              </button>
              <button aria-pressed={slot.mode === 'later'} onClick={() => setSheet(true)}>
                {slot.mode === 'later' ? `${slot.from} → ${slot.to}` : 'Plus tard'}
              </button>
            </div>
            {slot.mode === 'now' && (
              <div className="chips" role="group" aria-label="Durée">
                {[30, 60, 120, 180].map((m) => (
                  <button key={m} className="chip" aria-pressed={slot.duration === m} onClick={() => setSlot({ ...slot, duration: m })}>
                    {durationLabel(m)}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="stack gap-8">
            <span className="t-caption t-strong">Bâtiments</span>
            <BuildingChips value={building} onChange={setBuilding} />
          </div>
          <div className="stack gap-8">
            <span className="t-caption t-strong">Étage</span>
            <div className="chips" role="group" aria-label="Étage">
              {[
                { v: null, l: 'Tous' },
                { v: 0, l: 'RDC' },
                { v: 1, l: '1er' },
              ].map(({ v, l }) => (
                <button key={l} className="chip" aria-pressed={floor === v} onClick={() => setFloor(v)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      <div className="spacer" />
      <NavLink to="/moi" className="row gap-12" style={{ textDecoration: 'none' }}>
        <span className="avatar">{initials(profile?.display_name ?? '?')}</span>
        <span>
          <span className="t-strong">{profile?.display_name ?? '…'}</span>
          <br />
          <span className="t-caption">{myPresence ? `En ${myPresence.room_id} jusqu'à ${fmtTime(myPresence.effective_end)}` : 'Aucune présence en cours'}</span>
        </span>
      </NavLink>
      <SlotSheet open={sheet} onClose={() => setSheet(false)} laterOnly />
    </aside>
  )
}
