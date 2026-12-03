import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, RotateCw, Search, Undo2, X } from 'lucide-react'
import { useAuth } from '../state/auth'
import { useSite } from '../state/site'
import { useDesktop, useNow } from '../state/hooks'
import { pushRecent, readRecents, useGroups, usePromos } from '../state/edt'
import { api, errorMessage } from '../lib/api'
import { DEPARTMENTS, DEPT_ORDER, concerns, daySegments, groupCode, parseModule, promoLabel, sessionTag, sortPromos, type GroupOption } from '../lib/edt'
import { BUILDINGS, floorShort } from '../lib/rooms'
import { TZ, addMin, atParis, dayKey, fmtDuration, fmtLongDay, fmtSynced, fmtTime } from '../lib/time'
import { dayTitle, mondayOf } from '../lib/teachers'
import type { PromoClass, Promo } from '../lib/types'
import { Banner, Sheet, useToast } from '../components/ui'

interface Target {
  promo: number
  td: string
  tp: string | null
}

const weekdayFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, weekday: 'short' })
const dayNumFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, day: 'numeric' })
const monthFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, day: 'numeric', month: 'long' })
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const noon = (d: string) => atParis(d, '12:00')
const plusDays = (d: string, n: number) => dayKey(addMin(noon(d), n * 24 * 60))

/** Lundi de la semaine à afficher : la semaine en cours, ou la suivante le week-end. */
function startMonday(now: Date): string {
  const wd = noon(dayKey(now)).getUTCDay()
  const m = mondayOf(now)
  return wd === 0 || wd === 6 ? plusDays(m, 7) : m
}

/** Salle lisible : « INFO-016 », sinon le texte Formadep nettoyé. */
const roomText = (c: PromoClass) => c.room_id ?? (c.room_raw.replace(/[.!_\s]+$/g, '').trim() || 'salle ?')
const teacherText = (t: string | null) => (!t ? '' : /autonomie/i.test(t) ? 'en autonomie' : t)
const isRealTeacher = (t: string | null) => !!t && !/autonomie|^ens\d*$/i.test(t)

/** Écrans 42 à 46 : emploi du temps de son groupe, ou de n'importe quel groupe. */
export function Edt() {
  const { profile } = useAuth()
  const desktop = useDesktop()
  const navigate = useNavigate()
  const now = useNow(60_000)
  const [params] = useSearchParams()
  const promos = usePromos()
  const { roomsById } = useSite()

  const mine: Target | null = profile?.promo_id && profile.group_td ? { promo: profile.promo_id, td: profile.group_td, tp: profile.group_tp } : null
  const other: Target | null = params.get('promo') && params.get('td') ? { promo: Number(params.get('promo')), td: params.get('td')!, tp: params.get('tp') || null } : null
  const target = other ?? mine
  const viewingOther = !!other && !(mine && other.promo === mine.promo && other.td === mine.td && other.tp === mine.tp)

  const [picker, setPicker] = useState(false)
  const [monday, setMonday] = useState(() => startMonday(now))
  const [day, setDay] = useState<string | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [week, setWeek] = useState<{ key: string; classes: PromoClass[]; syncedAt: string | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [span, setSpan] = useState<{ first: string; last: string } | null>(null)
  const groups = useGroups(target?.promo ?? null)
  const toast = useToast()
  // actualisation demandée : la semaine concernée et la date de récupération à dépasser
  const [refresh, setRefresh] = useState<{ key: string; before: string | null } | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    api.classesSpan().then(setSpan).catch(() => {})
  }, [])

  const weekKey = target ? `${target.promo}|${monday}` : ''
  useEffect(() => {
    if (!target) return
    let alive = true
    const from = atParis(monday, '00:00')
    Promise.all([api.promoClasses(target.promo, from, addMin(from, 7 * 24 * 60)), api.weekSyncedAt(target.promo, monday).catch(() => null)])
      .then(([classes, syncedAt]) => {
        if (!alive) return
        setWeek({ key: weekKey, classes, syncedAt })
        setError(null)
      })
      .catch((e) => alive && setError(errorMessage(e)))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekKey, reload])

  // attente de l'actualisation : la date de récupération de la semaine change quand le scraper a fini
  useEffect(() => {
    if (!refresh || !target) return
    const [promo, week] = refresh.key.split('|')
    const started = Date.now()
    const timer = setInterval(() => {
      api
        .weekScrapedAt(Number(promo), week!)
        .then((at) => {
          if (at && at !== refresh.before) {
            setRefresh(null)
            setReload((n) => n + 1)
            toast('Emploi du temps à jour')
          } else if (Date.now() - started > 4 * 60_000) {
            setRefresh(null)
            toast("Formadep n'a pas répondu à temps, réessaie plus tard.")
          }
        })
        .catch(() => {})
    }, 10_000)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh])

  async function askRefresh() {
    if (!target || refresh) return
    const key = weekKey
    try {
      const before = await api.weekScrapedAt(target.promo, monday)
      setRefresh({ key, before })
      const r = await api.refreshWeek(target.promo, monday)
      if (r.status === 'recent' && before && r.requested_at && new Date(before) >= new Date(r.requested_at)) {
        // la dernière actualisation (moins de 5 min) est déjà arrivée
        setRefresh(null)
        toast("Déjà à jour : actualisé il y a moins de 5 minutes.")
        return
      }
      toast(r.status === 'recent' ? 'Actualisation déjà en cours, encore un instant.' : 'Actualisation lancée, environ une minute.')
    } catch (e) {
      setRefresh(null)
      toast(errorMessage(e))
    }
  }
  const refreshing = refresh?.key === weekKey

  const loaded = week?.key === weekKey
  const classes = useMemo(
    () => (loaded && target ? week!.classes.filter((c) => concerns(c.module, target.td, target.tp)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loaded, week, target?.td, target?.tp],
  )
  const days = useMemo(() => [0, 1, 2, 3, 4].map((i) => plusDays(monday, i)), [monday])
  const todayKey = dayKey(now)
  const shownDay = day && days.includes(day) ? day : days.includes(todayKey) ? todayKey : days[0]
  const byDay = useMemo(() => {
    const m = new Map<string, PromoClass[]>()
    for (const c of classes) {
      const k = dayKey(c.starts_at)
      m.set(k, [...(m.get(k) ?? []), c])
    }
    return m
  }, [classes])

  const canPrev = !span || plusDays(monday, -3) >= span.first
  const canNext = !span || plusDays(monday, 7) <= span.last
  const goWeek = (n: number) => {
    setMonday(plusDays(monday, 7 * n))
    setDay(null)
    setSelected(null)
  }

  const promo = promos?.find((p) => p.id === target?.promo) ?? null
  const dept = promo ? DEPARTMENTS[promo.department_id] : null
  const code = target ? groupCode(target.td, target.tp) : ''
  const caption = [dept ? `BUT ${dept.short}` : null, promo ? promoLabel(promo.name).label : null, code].filter(Boolean).join(' · ')

  // ---------- pas encore de formation (écran 46)
  if (!target)
    return (
      <main className="screen">
        <div className="pad stack gap-16">
          <h1 className="t-title">Emploi du temps</h1>
          <section className="hero stack gap-12">
            <span className="edt-empty-icon">
              <CalendarDays size={26} aria-hidden />
            </span>
            <h2 className="t-h2" style={{ fontSize: 24, margin: 0 }}>
              Ton emploi du temps ici
            </h2>
            <p style={{ margin: 0, opacity: 0.75 }}>Indique ton BUT, ta promo et ton groupe : on t'affiche tes cours, la salle et le prof, jour par jour.</p>
            <Link to="/edt/formation" className="btn btn-lime block">
              Choisir ma formation
            </Link>
          </section>
          <button className="card row gap-12 edt-other-link" onClick={() => setPicker(true)}>
            <Search size={20} aria-hidden />
            <span className="grow" style={{ textAlign: 'left' }}>
              <span className="t-strong">Voir l'emploi du temps d'un groupe</span>
              <br />
              <span className="t-caption">Sans choisir le tien</span>
            </span>
            <ChevronRight size={18} className="t-muted" aria-hidden />
          </button>
        </div>
        <GroupPicker open={picker} onClose={() => setPicker(false)} promos={promos} initial={null} />
      </main>
    )

  const header = (
    <div className="stack gap-12">
      <div className="stack gap-4">
        <span className="t-caption">{caption}</span>
        <h1 className="t-title">{viewingOther ? `Emploi du temps de ${code}` : 'Mon emploi du temps'}</h1>
      </div>
      <div className="chips edt-switch" role="group" aria-label="Groupe affiché">
        {viewingOther ? (
          <>
            <button className={`chip edt-current ${dept ? BUILDINGS[dept.building].cls : ''}`} onClick={() => setPicker(true)} aria-label={`${code} : changer de groupe`}>
              {code}
              <X size={14} aria-hidden onClick={(e) => (e.stopPropagation(), navigate('/edt'))} />
            </button>
            {mine ? (
              <button className="chip" onClick={() => navigate('/edt')}>
                <Undo2 size={16} aria-hidden /> Revenir au mien ({groupCode(mine.td, mine.tp)})
              </button>
            ) : (
              <button className="chip" onClick={() => setPicker(true)}>
                <Search size={16} aria-hidden /> Changer de groupe
              </button>
            )}
          </>
        ) : (
          <>
            <span className="chip" aria-pressed="true">
              {code} · moi
            </span>
            <button className="chip" onClick={() => setPicker(true)}>
              <Search size={16} aria-hidden /> Voir un autre groupe
            </button>
          </>
        )}
      </div>
    </div>
  )

  const weekNav = (
    <div className="row edt-weeknav">
      <span className="grow stack">
        <span className="t-strong">Semaine du {monthFmt.format(noon(monday))}</span>
        {loaded && week!.syncedAt && <span className="t-caption">{fmtSynced(week!.syncedAt, now)}</span>}
      </span>
      <button
        className={`icon-btn day-nav-arrow ${refreshing ? 'is-spinning' : ''}`}
        aria-label={refreshing ? 'Actualisation en cours' : 'Actualiser depuis Formadep'}
        title="Actualiser depuis Formadep"
        disabled={!!refresh}
        onClick={() => void askRefresh()}
      >
        <RotateCw size={18} aria-hidden />
      </button>
      <button className="icon-btn day-nav-arrow" aria-label="Semaine précédente" disabled={!canPrev} onClick={() => goWeek(-1)}>
        <ChevronLeft size={20} aria-hidden />
      </button>
      <button className="icon-btn day-nav-arrow" aria-label="Semaine suivante" disabled={!canNext} onClick={() => goWeek(1)}>
        <ChevronRight size={20} aria-hidden />
      </button>
    </div>
  )

  const info = (c: PromoClass) => {
    const room = c.room_id ? roomsById.get(c.room_id) : undefined
    return {
      title: parseModule(c.module).course,
      room: roomText(c),
      where: room ? `Bât. ${BUILDINGS[room.building_id].short} ${floorShort(room.floor)}` : null,
      cls: room ? BUILDINGS[room.building_id].cls : dept ? BUILDINGS[dept.building].cls : '',
      teacher: teacherText(c.teacher),
      tag: sessionTag(c.module, c.kind, c.teacher, groups ?? []),
    }
  }

  // ---------- PC : semaine en grille, détail du cours à droite (D42)
  if (desktop)
    return (
      <main className="screen edt-desktop">
        <div className="stack gap-16" style={{ minWidth: 0 }}>
          <div className="row" style={{ alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
            {header}
          </div>
          {weekNav}
          {error && <Banner kind="error">{error}</Banner>}
          <WeekGrid days={days} byDay={byDay} loaded={loaded} now={now} info={info} selected={selected} onSelect={setSelected} />
        </div>
        <Detail classes={classes} byDay={byDay} now={now} selected={selected} info={info} loaded={loaded} />
        <GroupPicker open={picker} onClose={() => setPicker(false)} promos={promos} initial={target} />
      </main>
    )

  // ---------- téléphone : la semaine en pastilles, la journée en liste (écrans 42, 44)
  const dayClasses = byDay.get(shownDay) ?? []
  const items = daySegments(dayClasses, now)
  return (
    <main className="screen">
      <div className="pad stack gap-16">
        {header}
        <div className="stack gap-10">
          {weekNav}
          <div className="edt-days" role="tablist" aria-label="Jours de la semaine">
            {days.map((d) => {
              const n = (byDay.get(d) ?? []).filter((c) => !c.cancelled).length
              return (
                <button key={d} role="tab" aria-selected={d === shownDay} className={`edt-day ${d === todayKey ? 'is-today' : ''}`} onClick={() => setDay(d)}>
                  <span className="t-caption">{cap(weekdayFmt.format(noon(d)))}</span>
                  <span className="edt-day-num">{dayNumFmt.format(noon(d))}</span>
                  <span className="edt-dots" aria-label={`${n} cours`}>
                    {Array.from({ length: Math.min(n, 5) }, (_, i) => (
                      <i key={i} />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="stack gap-4">
          <h2 className="t-h2">{dayTitle(shownDay, todayKey)}</h2>
          <span className="t-caption">
            {fmtLongDay(noon(shownDay))}
            {loaded ? ` · ${dayClasses.filter((c) => !c.cancelled).length} cours` : ''}
          </span>
        </div>
        {error && <Banner kind="error">{error}</Banner>}
        {!loaded ? (
          <div className="skeleton" style={{ height: 220, borderRadius: 16 }} />
        ) : items.length === 0 ? (
          <p className="day-empty s-free">Pas de cours ce jour-là</p>
        ) : (
          <ol className="plan edt-plan">
            {items.map((it) =>
              it.kind === 'class' ? (
                <CourseItem key={`c${it.c.id}`} c={it.c} now={it.now} info={info(it.c)} />
              ) : (
                <li key={`g${it.start.getTime()}`} className={`slot ${it.kind === 'free' ? 's-free' : 'k-class s-pause edt-pause'}`}>
                  <span className="hours">
                    {fmtTime(it.start)}
                    <br />
                    {fmtTime(it.end)}
                  </span>
                  <span className="block">{it.kind === 'free' ? `Pas de cours · ${fmtDuration(it.end.getTime() - it.start.getTime())}` : 'Pause'}</span>
                </li>
              ),
            )}
          </ol>
        )}
      </div>
      <GroupPicker open={picker} onClose={() => setPicker(false)} promos={promos} initial={target} />
    </main>
  )
}

type Info = (c: PromoClass) => { title: string; room: string; where: string | null; cls: string; teacher: string; tag: string }

function CourseItem({ c, now, info }: { c: PromoClass; now: boolean; info: ReturnType<Info> }) {
  const body = (
    <>
      <span className="grow stack gap-4" style={{ minWidth: 0 }}>
        <span className="edt-title">
          {info.title}
          {now && <span className="edt-now">maintenant</span>}
          {c.cancelled && <span className="edt-cancel">annulé</span>}
        </span>
        <span className="t-caption">{[info.room, info.where, info.teacher].filter(Boolean).join(' · ')}</span>
        <span className="edt-tag">{info.tag}</span>
      </span>
      {c.room_id && <ChevronRight size={18} className="t-muted" aria-hidden />}
    </>
  )
  return (
    <li className={`edt-item ${info.cls} ${now ? 'is-now' : ''} ${c.cancelled ? 'is-cancelled' : ''}`}>
      <span className="hours">
        <b>{fmtTime(c.starts_at)}</b>
        <br />
        {fmtTime(c.ends_at)}
      </span>
      {c.room_id ? (
        <Link to={`/salle/${encodeURIComponent(c.room_id)}`} className="edt-card">
          {body}
        </Link>
      ) : (
        <div className="edt-card">{body}</div>
      )}
    </li>
  )
}

/** Grille du lundi au vendredi ; les séances qui se chevauchent (demi-groupes) côte à côte. */
function WeekGrid(p: {
  days: string[]
  byDay: Map<string, PromoClass[]>
  loaded: boolean
  now: Date
  info: Info
  selected: number | null
  onSelect: (id: number) => void
}) {
  const all = [...p.byDay.values()].flat()
  const hourOf = (d: string) => {
    const t = fmtTime(d).split(':').map(Number)
    return t[0] + t[1] / 60
  }
  const h0 = Math.max(7, Math.min(8, ...all.map((c) => Math.floor(hourOf(c.starts_at)))))
  const h1 = Math.min(21, Math.max(18, ...all.map((c) => Math.ceil(hourOf(c.ends_at)))))
  const PH = 54
  const todayKey = dayKey(p.now)
  return (
    <div className="edt-grid" style={{ ['--ph' as string]: `${PH}px`, height: (h1 - h0) * PH + 52 }}>
      <div className="edt-grid-head">
        <span />
        {p.days.map((d) => (
          <span key={d} className={`edt-grid-day ${d === todayKey ? 'is-today' : ''}`}>
            {cap(weekdayFmt.format(noon(d)))} <b>{dayNumFmt.format(noon(d))}</b>
          </span>
        ))}
      </div>
      <div className="edt-grid-body">
        <div className="edt-grid-hours">
          {Array.from({ length: h1 - h0 + 1 }, (_, i) => (
            <span key={i} style={{ top: i * PH }}>
              {String(h0 + i).padStart(2, '0')}:00
            </span>
          ))}
        </div>
        {p.days.map((d) => {
          const list = [...(p.byDay.get(d) ?? [])].sort((a, b) => a.starts_at.localeCompare(b.starts_at))
          // couloirs : une séance va dans le premier couloir libre
          const lanes: string[] = []
          const laneOf = new Map<number, number>()
          for (const c of list) {
            let l = lanes.findIndex((end) => end <= c.starts_at)
            if (l < 0) l = lanes.push('') - 1
            lanes[l] = c.ends_at
            laneOf.set(c.id, l)
          }
          const n = Math.max(1, lanes.length)
          return (
            <div key={d} className={`edt-grid-col ${d === todayKey ? 'is-today' : ''}`}>
              {Array.from({ length: h1 - h0 }, (_, i) => (
                <i key={i} className="edt-grid-line" style={{ top: i * PH }} />
              ))}
              {d === todayKey && hourOf(p.now.toISOString()) >= h0 && hourOf(p.now.toISOString()) <= h1 && (
                <i className="edt-grid-now" style={{ top: (hourOf(p.now.toISOString()) - h0) * PH }} />
              )}
              {p.loaded &&
                list.map((c) => {
                  const inf = p.info(c)
                  const top = (hourOf(c.starts_at) - h0) * PH
                  const h = (hourOf(c.ends_at) - hourOf(c.starts_at)) * PH
                  const l = laneOf.get(c.id)!
                  const now = p.now >= new Date(c.starts_at) && p.now < new Date(c.ends_at)
                  return (
                    <button
                      key={c.id}
                      className={`edt-block ${inf.cls} ${now ? 'is-now' : ''} ${p.selected === c.id ? 'is-selected' : ''} ${c.cancelled ? 'is-cancelled' : ''}`}
                      style={{ top: top + 1, height: h - 3, left: `calc(${(l / n) * 100}% + 3px)`, width: `calc(${100 / n}% - 6px)` }}
                      onClick={() => p.onSelect(c.id)}
                      aria-label={`${inf.title}, ${fmtTime(c.starts_at)} – ${fmtTime(c.ends_at)}, ${inf.room}`}
                    >
                      <b>{inf.title}</b>
                      <span>
                        {fmtTime(c.starts_at)} – {fmtTime(c.ends_at)} · {inf.room}
                      </span>
                      {h > 110 && inf.teacher && <span>{inf.teacher}</span>}
                    </button>
                  )
                })}
            </div>
          )
        })}
      </div>
      {!p.loaded && <div className="skeleton edt-grid-loading" />}
    </div>
  )
}

function Detail(p: { classes: PromoClass[]; byDay: Map<string, PromoClass[]>; now: Date; selected: number | null; info: Info; loaded: boolean }) {
  const live = p.classes.filter((c) => !c.cancelled)
  const pick =
    p.classes.find((c) => c.id === p.selected) ??
    live.find((c) => p.now >= new Date(c.starts_at) && p.now < new Date(c.ends_at)) ??
    live.find((c) => new Date(c.starts_at) > p.now) ??
    live[0]
  if (!p.loaded) return <aside className="edt-detail"><div className="skeleton" style={{ height: 160, borderRadius: 28 }} /></aside>
  if (!pick)
    return (
      <aside className="edt-detail">
        <p className="card t-muted">Pas de cours cette semaine.</p>
      </aside>
    )
  const inf = p.info(pick)
  const now = p.now >= new Date(pick.starts_at) && p.now < new Date(pick.ends_at)
  const k = dayKey(pick.starts_at)
  const after = (p.byDay.get(k) ?? []).filter((c) => c.starts_at > pick.starts_at && c.id !== pick.id)
  return (
    <aside className="edt-detail stack gap-16" aria-label="Détail du cours">
      <section className={`hero room-hero ${inf.cls}`} style={{ background: 'var(--b, var(--color-bg-ink))', borderRadius: 28 }}>
        <span className="shape circle" style={{ width: 130, height: 130, right: -30, top: -46, background: 'rgb(255 255 255 / .16)' }} />
        <span className="t-label" style={{ color: 'var(--color-accent-lime)' }}>
          {pick.cancelled ? 'Annulé' : now ? 'Maintenant' : new Date(pick.starts_at) > p.now ? cap(dayTitle(k, dayKey(p.now))) : 'Terminé'}
        </span>
        <div className="t-title" style={{ margin: '4px 0', fontSize: 28 }}>
          {inf.title}
        </div>
        <div className="sub" style={{ fontSize: 13 }}>
          {fmtTime(pick.starts_at)} – {fmtTime(pick.ends_at)} · {inf.tag}
        </div>
      </section>
      <div className="list-card">
        {pick.room_id ? (
          <Link to={`/salle/${encodeURIComponent(pick.room_id)}`} className="list-item">
            <span className="grow">
              <span className="t-strong">{inf.room}</span>
              <br />
              <span className="t-caption">{inf.where ?? 'Salle'}</span>
            </span>
            <ChevronRight size={18} className="t-muted" aria-hidden />
          </Link>
        ) : (
          <div className="list-item">
            <span className="grow">
              <span className="t-strong">{inf.room}</span>
            </span>
          </div>
        )}
        {inf.teacher &&
          (isRealTeacher(pick.teacher) ? (
            <Link to={`/profs/${encodeURIComponent(pick.teacher!)}`} className="list-item">
              <span className="grow">
                <span className="t-strong">{inf.teacher}</span>
                <br />
                <span className="t-caption">Voir où il est après le cours</span>
              </span>
              <ChevronRight size={18} className="t-muted" aria-hidden />
            </Link>
          ) : (
            <div className="list-item">
              <span className="t-strong">{cap(inf.teacher)}</span>
            </div>
          ))}
      </div>
      {pick.room_id && (
        <Link to={`/carte/${encodeURIComponent(pick.room_id)}`} className="btn btn-primary block">
          Voir la salle sur la carte
        </Link>
      )}
      {after.length > 0 && (
        <section className="stack gap-8">
          <h2 className="t-h2">Ensuite ce jour-là</h2>
          {after.map((c) => {
            const i = p.info(c)
            return (
              <div key={c.id} className="row gap-12">
                <span className="t-strong" style={{ width: 44 }}>
                  {fmtTime(c.starts_at)}
                </span>
                <span className="grow">
                  <span className="t-strong">{i.title}</span>
                  <br />
                  <span className="t-caption">{[i.room, i.teacher].filter(Boolean).join(' · ')}</span>
                </span>
              </div>
            )
          })}
        </section>
      )}
    </aside>
  )
}

/** Écran 43 : choisir un autre groupe (BUT, promo, groupe, demi-groupe), plus les groupes récents. */
function GroupPicker({ open, onClose, promos, initial }: { open: boolean; onClose: () => void; promos: Promo[] | null; initial: Target | null }) {
  const navigate = useNavigate()
  const [promoId, setPromoId] = useState<number | null>(initial?.promo ?? null)
  const [dept, setDept] = useState<number | null>(null)
  const [td, setTd] = useState<string | null>(initial?.td ?? null)
  const [tp, setTp] = useState<string | null>(initial?.tp ?? null)
  const groups = useGroups(promoId)
  const group: GroupOption | null = groups?.find((g) => g.td === td) ?? null
  const recents = useMemo(() => (open ? readRecents() : []), [open])
  useEffect(() => {
    if (dept == null && promos && promoId != null) setDept(promos.find((p) => p.id === promoId)?.department_id ?? null)
  }, [promos, promoId, dept])
  const list = sortPromos((promos ?? []).filter((p) => p.department_id === dept))
  const go = (t: Target) => {
    pushRecent(t)
    onClose()
    navigate(`/edt?promo=${t.promo}&td=${encodeURIComponent(t.td)}${t.tp ? `&tp=${encodeURIComponent(t.tp)}` : ''}`)
  }
  const ready = promoId != null && td
  return (
    <Sheet open={open} onClose={onClose} title="Voir un autre groupe">
      <div className="stack gap-16">
        <div className="stack gap-8">
          <span className="t-strong">BUT</span>
          <div className="chips wrap" role="radiogroup" aria-label="BUT">
            {DEPT_ORDER.map((id) => [id, DEPARTMENTS[id]] as const).map(([id, d]) => (
              <button
                key={id}
                className={`chip ${BUILDINGS[d.building].cls}`}
                aria-pressed={dept === Number(id)}
                onClick={() => {
                  setDept(Number(id))
                  setPromoId(null)
                  setTd(null)
                  setTp(null)
                }}
              >
                <span className="dot" aria-hidden /> {d.short}
              </button>
            ))}
          </div>
        </div>
        {dept != null && (
          <div className="stack gap-8">
            <span className="t-strong">Promo</span>
            <div className="chips wrap" role="radiogroup" aria-label="Promo">
              {list.map((p) => (
                <button
                  key={p.id}
                  className="chip"
                  aria-pressed={promoId === p.id}
                  title={p.name}
                  onClick={() => {
                    setPromoId(p.id)
                    setTd(null)
                    setTp(null)
                  }}
                >
                  {promoLabel(p.name).label.replace(' · initiale', '')}
                </button>
              ))}
            </div>
          </div>
        )}
        {promoId != null && (
          <div className="stack gap-8">
            <span className="t-strong">Groupe</span>
            {groups === null ? (
              <div className="skeleton" style={{ height: 40, borderRadius: 999 }} />
            ) : groups.length === 0 ? (
              <span className="t-caption">Aucun cours récupéré pour cette promo.</span>
            ) : (
              <div className="chips wrap" role="radiogroup" aria-label="Groupe">
                {groups.map((g) => (
                  <button
                    key={g.td}
                    className="chip"
                    aria-pressed={td === g.td}
                    onClick={() => {
                      setTd(g.td)
                      setTp(null)
                    }}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {group && group.tps.length > 0 && (
          <div className="stack gap-8">
            <span className="t-strong">Demi-groupe de TP</span>
            <div className="chips wrap" role="radiogroup" aria-label="Demi-groupe">
              <button className="chip" aria-pressed={tp === null} onClick={() => setTp(null)}>
                Tout le groupe
              </button>
              {group.tps.map((t) => (
                <button key={t.tp} className="chip" aria-pressed={tp === t.tp} onClick={() => setTp(t.tp)}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {recents.length > 0 && (
          <div className="stack gap-8">
            <span className="t-caption">Récents</span>
            <div className="chips wrap">
              {recents.map((r) => (
                <button key={`${r.promo}${r.td}${r.tp}`} className="chip" onClick={() => go(r)}>
                  {groupCode(r.td, r.tp)}
                </button>
              ))}
            </div>
          </div>
        )}
        <button className="btn btn-primary block" disabled={!ready} onClick={() => ready && go({ promo: promoId!, td: td!, tp: group?.tps.length ? tp : null })}>
          {ready ? `Voir l'emploi du temps de ${groupCode(td, group?.tps.length ? tp : null)}` : 'Choisis un groupe'}
        </button>
      </div>
    </Sheet>
  )
}

