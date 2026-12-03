import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronRight, Moon, Navigation, Sun } from 'lucide-react'
import { api } from '../lib/api'
import { BUILDINGS, BUILDING_ORDER, floorShort, initials } from '../lib/rooms'
import { courseParts, firstName, freeByBuilding, nextClassFor, startsLabel } from '../lib/home'
import { addMin, fmtDay, fmtTime } from '../lib/time'
import type { PromoClass, TeacherStatus } from '../lib/types'
import { useAuth } from '../state/auth'
import { useFilters } from '../state/filters'
import { useMedia, useNow } from '../state/hooks'
import { useSettings } from '../state/settings'
import { useSite } from '../state/site'
import { resolveTheme } from '../state/theme'
import { Banner } from '../components/ui'
import { CurrentPresenceLink, PendingPresenceCard } from '../components/PresenceCards'
import { SiteMini } from '../components/SiteMini'

/*
 * Dernières données chargées, gardées le temps de la session : en revenant sur l'accueil, les cartes
 * s'affichent tout de suite à leur taille finale (pas de saut de la carte du site), puis se mettent à jour.
 */
const classesCache = new Map<number, PromoClass[]>()
const teachersCache = new Map<string, TeacherStatus>()

/** Accueil : salles libres par bâtiment, profs suivis, prochain cours et carte du site. */
export function Accueil() {
  const now = useNow()
  const { profile } = useAuth()
  const { data, loading, stale, myPresence } = useSite()
  const [settings, setSettings] = useSettings()
  const systemDark = useMedia('(prefers-color-scheme: dark)')
  const dark = resolveTheme(settings.theme, systemDark) === 'dark'

  const pending = myPresence && !myPresence.checked_in_at ? myPresence : null
  const current = myPresence?.checked_in_at ? myPresence : null
  const announcement = data?.announcements[0]
  const date = fmtDay(now)

  return (
    <main className="screen hub">
      <header className="pad hub-head">
        <div>
          <span className="t-caption">
            {date.charAt(0).toUpperCase() + date.slice(1)} · {fmtTime(now)}
          </span>
          <h1 className="t-title" style={{ marginTop: 4 }}>
            Salut {firstName(profile?.display_name) || '!'}
          </h1>
        </div>
        <button className="icon-btn hub-theme" aria-label={dark ? 'Passer en mode clair' : 'Passer en mode sombre'} onClick={() => setSettings({ theme: dark ? 'light' : 'dark' })}>
          {dark ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </header>

      {(stale || announcement || pending || current) && (
        <div className="pad stack gap-12 mt-16">
          {stale && data && <Banner kind="error">Hors ligne. Les données datent de {fmtTime(data.updatedAt)}.</Banner>}
          {announcement && !stale && <Banner kind={announcement.level === 'info' ? 'info' : 'warning'}>{announcement.message}</Banner>}
          {pending && <PendingPresenceCard p={pending} />}
          {current && <CurrentPresenceLink p={current} />}
        </div>
      )}

      <div className="pad hub-grid mt-16">
        <FreeRooms loading={loading} />
        <FavTeachers names={settings.followedTeachers} now={now} />
        <NextClass now={now} />
        <SiteCard />
      </div>
    </main>
  )
}

function FreeRooms({ loading }: { loading: boolean }) {
  const { data } = useSite()
  const { setBuilding } = useFilters()
  const navigate = useNavigate()
  const counts = useMemo(() => {
    if (!data) return null
    return freeByBuilding(data.statuses, new Set(data.rooms.filter((r) => r.bookable).map((r) => r.id)))
  }, [data])
  const total = counts ? BUILDING_ORDER.reduce((n, b) => n + counts[b], 0) : 0
  const open = (b: (typeof BUILDING_ORDER)[number] | null) => {
    setBuilding(b)
    navigate('/salles')
  }
  return (
    <section className="hub-free" aria-label="Salles libres maintenant">
      <div className="hub-free-head">
        <span className="hub-free-total">{loading || !counts ? '…' : total}</span>
        <span className="hub-free-text">
          <span className="t-strong">{total > 1 ? 'salles libres' : 'salle libre'}</span>
          <span className="hub-free-sub">maintenant</span>
        </span>
        <button className="hub-free-more" onClick={() => open(null)}>
          Voir <ChevronRight size={16} aria-hidden />
        </button>
      </div>
      <div className="hub-free-strip">
        {BUILDING_ORDER.map((b) => {
          const n = counts?.[b] ?? 0
          return (
            <button key={b} className={`hub-free-cell ${BUILDINGS[b].cls} ${counts && n === 0 ? 'is-empty' : ''}`} onClick={() => open(b)} aria-label={`${BUILDINGS[b].name} : ${n} salle${n > 1 ? 's' : ''} libre${n > 1 ? 's' : ''}`}>
              <span className="hub-free-name">
                <span className="dot" aria-hidden /> {BUILDINGS[b].short}
              </span>
              <span className="hub-free-count">{loading || !counts ? '…' : n}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function FavTeachers({ names, now }: { names: string[]; now: Date }) {
  const { online } = useSite()
  const shown = names.slice(0, 3)
  const [rows, setRows] = useState<TeacherStatus[] | null>(() => {
    const known = shown.map((n) => teachersCache.get(n))
    return known.every(Boolean) ? (known as TeacherStatus[]) : null
  })
  const minute = Math.floor(now.getTime() / 60_000)
  const key = shown.join('|')
  useEffect(() => {
    if (shown.length === 0) return setRows([])
    let alive = true
    api
      .teacherStatus({ names: shown })
      .then((r) => {
        for (const t of r) teachersCache.set(t.name, t)
        if (alive) setRows(r)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, minute, online])
  const byName = new Map((rows ?? []).map((t) => [t.name, t]))
  return (
    <section className="card hub-card hub-profs" aria-label="Profs suivis">
      <Link to="/profs" className="hub-title">
        <h2 className="t-h2">Profs suivis</h2>
        <ChevronRight size={18} aria-hidden />
      </Link>
      {shown.length === 0 ? (
        <p className="t-caption" style={{ margin: 0 }}>
          Touche l'étoile sur la fiche d'un prof pour le retrouver ici.
        </p>
      ) : (
        <ul className="hub-prof-list">
          {shown.map((name) => {
            const t = byName.get(name)
            const state = t ? (t.status === 'free' && !t.free_until ? 'done' : t.status) : 'unknown'
            return (
              <li key={name}>
                <Link to={`/profs/${encodeURIComponent(name)}`} className={`hub-prof is-${state}`}>
                  <span className="avatar" aria-hidden>
                    {initials(name)}
                  </span>
                  <span className="hub-prof-text">
                    <span className="t-strong">{name}</span>
                    <span className={`t-caption hub-prof-state is-${state}`}>
                      <span className="dot" aria-hidden /> {t ? profDetail(t) : '…'}
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** Ligne courte sous le nom du prof : sa salle s'il est en cours, sinon libre jusqu'à quand. */
function profDetail(t: TeacherStatus): string {
  if (t.status === 'class') return t.room_label ?? 'En cours'
  if (t.status === 'free') return t.free_until ? `Libre · jusqu'à ${fmtTime(t.free_until)}` : "Fini auj."
  return "Pas de cours"
}

function NextClass({ now }: { now: Date }) {
  const { profile } = useAuth()
  const { roomsById, online } = useSite()
  const promo = profile?.promo_id ?? null
  const [classes, setClasses] = useState<{ promo: number; list: PromoClass[] } | null>(() => {
    const list = promo ? classesCache.get(promo) : undefined
    return promo && list ? { promo, list } : null
  })
  const td = profile?.group_td ?? null
  const tp = profile?.group_tp ?? null
  // les séances des 2 semaines à venir, rechargées toutes les 10 minutes
  const slice = Math.floor(now.getTime() / 600_000)
  useEffect(() => {
    if (!promo) return
    let alive = true
    const from = new Date(slice * 600_000)
    api
      .promoClasses(promo, addMin(from, -12 * 60), addMin(from, 14 * 24 * 60))
      .then((list) => {
        classesCache.set(promo, list)
        if (alive) setClasses({ promo, list })
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [promo, slice, online])

  if (!promo || !td)
    return (
      <section className="hero hub-card hub-next" aria-label="Prochain cours">
        <span className="hub-next-label">Prochain cours</span>
        <p style={{ margin: 0, opacity: 0.8 }}>Choisis ta formation pour voir ton prochain cours ici.</p>
        <Link to="/edt/formation" className="btn btn-lime btn-sm">
          Choisir ma formation
        </Link>
      </section>
    )

  const c = classes?.promo === promo ? nextClassFor(classes.list, td, tp, now) : null
  const room = c?.room_id ? roomsById.get(c.room_id) : null
  const parts = c ? courseParts(c.module) : null
  return (
    <section className="hero hub-card hub-next" aria-label="Prochain cours">
      <Link to="/edt" className="hub-next-label">
        Prochain cours
      </Link>
      {classes?.promo !== promo ? (
        <NextClassSkeleton />
      ) : !c || !parts ? (
        <p style={{ margin: 0, opacity: 0.8 }}>Aucun cours dans les deux semaines à venir.</p>
      ) : (
        <>
          <span className="hub-next-when">{startsLabel(c.starts_at, c.ends_at, now)}</span>
          <span>
            <span className="hub-next-code">{parts.code}</span>
            {parts.name && <span className="hub-next-name">{parts.name}</span>}
          </span>
          <span className="spacer" />
          <span className="hub-next-room">
            <span>
              <span className="t-code">{c.room_id ?? (c.room_raw.trim() || 'Salle ?')}</span>
              <span className="hub-next-sub">
                {fmtTime(c.starts_at)}
                {room ? ` · ${floorShort(room.floor)}` : ''}
              </span>
            </span>
            {c.room_id && (
              <Link to={`/carte/${encodeURIComponent(c.room_id)}`} className="hub-next-go" aria-label={`Voir ${c.room_id} sur la carte`}>
                <Navigation size={20} aria-hidden />
              </Link>
            )}
          </span>
        </>
      )}
    </section>
  )
}

/** Même mise en page que la carte chargée (mêmes hauteurs) : rien ne bouge quand les cours arrivent. */
function NextClassSkeleton() {
  return (
    <>
      <span className="hub-next-when hub-sk" aria-hidden>
        Demain
      </span>
      <span aria-hidden>
        <span className="hub-next-code">
          <span className="hub-sk">R0.00</span>
        </span>
        <span className="hub-next-name">
          <span className="hub-sk">Chargement</span>
        </span>
      </span>
      <span className="spacer" />
      <span className="hub-next-room" aria-label="Chargement…">
        <span>
          <span className="t-code">
            <span className="hub-sk">XX-000</span>
          </span>
          <span className="hub-next-sub">
            <span className="hub-sk">00:00 · étage</span>
          </span>
        </span>
        <span className="hub-next-go hub-sk" aria-hidden />
      </span>
    </>
  )
}

function SiteCard() {
  return (
    <section className="hub-card hub-map" aria-label="Carte du site">
      <div className="hub-map-art">
        <SiteMini />
        <h2 className="hub-map-tag">Carte du site · 3D</h2>
      </div>
      <Link to="/carte" className="btn btn-primary block">
        Ouvrir la carte
      </Link>
    </section>
  )
}
