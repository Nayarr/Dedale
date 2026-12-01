import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight, BellRing, ChevronLeft, ChevronRight, Star } from 'lucide-react'
import { api } from '../lib/api'
import { BUILDINGS, floorShort } from '../lib/rooms'
import { addMin, atParis, dayKey, fmtDuration, fmtLongDay, fmtTime } from '../lib/time'
import { TEACHER_PILL, dayNavBounds, dayTitle, deptLabel, displayWeek, mondayOf, relDay, shortModule, stepSchoolDay, teacherDayPlan, weekSummary } from '../lib/teachers'
import type { TeacherClass, TeacherStatus } from '../lib/types'
import { askPermission, schedule } from '../lib/notify'
import { useDesktop, useNow } from '../state/hooks'
import { useSettings } from '../state/settings'
import { Banner, DayPlan, StatusPill, useToast } from '../components/ui'

/** Écrans 30 (en cours), 31 (entre deux cours), 32 (pas de cours aujourd'hui). */
export function Teacher() {
  const { name: raw = '' } = useParams()
  const name = decodeURIComponent(raw).toUpperCase()
  const now = useNow(60_000)
  const desktop = useDesktop()
  const toast = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [settings, setSettings] = useSettings()
  const [t, setT] = useState<TeacherStatus | null | undefined>(undefined)
  /** jour affiché dans l'emploi du temps (null = aujourd'hui) et ses cours */
  const [day, setDay] = useState<string | null>(null)
  const [dayClasses, setDayClasses] = useState<{ day: string; classes: TeacherClass[] } | null>(null)
  const [week, setWeek] = useState<TeacherClass[]>([])
  const [error, setError] = useState<string | null>(null)
  const minute = Math.floor(now.getTime() / 60_000)
  const todayKey = dayKey(new Date(minute * 60_000))
  const shown = day ?? todayKey
  // on ne va pas au-delà des jours dont on a l'emploi du temps : un jour non récupéré n'est pas un jour sans cours
  const [span, setSpan] = useState<{ first: string; last: string } | null>(null)
  useEffect(() => {
    api.classesSpan().then(setSpan).catch(() => {})
  }, [])
  const nav = dayNavBounds(todayKey)
  const bounds = {
    min: span && span.first > nav.min ? span.first : nav.min,
    max: span && span.last < nav.max ? span.last : nav.max,
  }
  const prevDay = stepSchoolDay(shown, -1)
  const nextDay = stepSchoolDay(shown, 1)

  // autre prof : on revient à aujourd'hui
  useEffect(() => setDay(null), [name])

  useEffect(() => {
    let cancelled = false
    api
      .teacherStatus({ names: [name] })
      .then((st) => {
        if (cancelled) return
        setT(st[0] ?? null)
        setError(null)
      })
      .catch((e) => !cancelled && setError((e as Error).message))
    return () => {
      cancelled = true
    }
  }, [name, minute])

  useEffect(() => {
    let cancelled = false
    api
      .teacherClasses(name, atParis(shown, '00:00'), atParis(shown, '23:59'))
      .then((cl) => !cancelled && setDayClasses({ day: shown, classes: cl }))
      .catch((e) => !cancelled && setError((e as Error).message))
    return () => {
      cancelled = true
    }
  }, [name, shown, minute])

  const monday = t ? displayWeek(t, now) : null
  useEffect(() => {
    if (!t || t.status !== 'off' || !monday) return
    api.teacherClasses(name, atParis(monday, '00:00'), addMin(atParis(monday, '00:00'), 7 * 24 * 60)).then(setWeek).catch(() => {})
  }, [t, monday, name])

  const loaded = dayClasses?.day === shown
  const plan = useMemo(() => (loaded && dayClasses ? teacherDayPlan(dayClasses.classes, now) : []), [loaded, dayClasses, now])
  const followed = settings.followedTeachers.includes(name)
  const toggleFollow = () => {
    setSettings({ followedTeachers: followed ? settings.followedTeachers.filter((x) => x !== name) : [...settings.followedTeachers, name].sort() })
    toast(followed ? `${name} n'est plus suivi.` : `${name} est dans tes profs suivis.`)
  }

  async function remind(at: string, room: string | null) {
    if (!(await askPermission())) return toast('Autorise les notifications pour recevoir le rappel.')
    if (!settings.notifications) setSettings({ notifications: true })
    schedule(`prof:${name}`, new Date(at), `${name} a fini son cours`, room ? `Il sort de ${room}.` : 'Son cours est terminé.')
    toast(`On te prévient à ${fmtTime(at)}.`)
  }

  const back = (
    <div className="row" style={{ justifyContent: 'space-between', paddingRight: 12 }}>
      {desktop ? (
        <span />
      ) : (
        <button className="back" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(`/profs${params.get('q') ? `?q=${params.get('q')}` : ''}`))}>
          <ChevronLeft size={22} aria-hidden /> Profs
        </button>
      )}
      <button className="icon-btn" style={{ background: 'none' }} aria-pressed={followed} aria-label={followed ? 'Ne plus suivre' : 'Suivre'} onClick={toggleFollow}>
        <Star size={24} fill={followed ? 'var(--color-accent-lime)' : 'none'} />
      </button>
    </div>
  )

  if (error) return <main className="screen">{back}<div className="pad"><Banner kind="error">{error}</Banner></div></main>
  if (t === undefined) return <main className="screen">{back}<div className="pad"><div className="skeleton" style={{ height: 160, borderRadius: 28 }} /></div></main>
  if (t === null)
    return (
      <main className="screen">
        {back}
        <div className="pad stack gap-12">
          <h1 className="t-title">{name}</h1>
          <div className="card t-muted">Aucun cours trouvé pour ce nom dans les emplois du temps des deux derniers mois.</div>
        </div>
      </main>
    )

  const pill = TEACHER_PILL[t.status]
  const dept = deptLabel(t.departments)
  const heroPill =
    t.status === 'class' ? `En cours jusqu'à ${fmtTime(t.ends_at!)}` : t.status === 'free' ? 'Pas en cours' : "Pas de cours aujourd'hui"

  return (
    <main className="screen">
      {back}
      <div className="pad stack gap-12">
        <section className="hero stack gap-4">
          <span className="shape circle" style={{ width: 120, height: 120, right: -28, top: -50, background: heroBlob(t) }} />
          <h1 className="t-code-xl" style={{ fontSize: t.name.length > 10 ? 32 : 44 }}>
            {t.name}
          </h1>
          <span style={{ opacity: 0.75, fontSize: 13 }}>
            {dept ? `Enseigne en ${dept} · ` : ''}
            {t.week_classes} cours cette semaine
          </span>
          <span className="mt-8">
            <StatusPill state={pill.state} label={heroPill} />
          </span>
        </section>

        {t.status === 'class' && (
          <>
            <RoomCard label="Maintenant il est en" room={t.room_label} roomId={t.room_id} building={t.building_id} floor={t.floor} extra={shortModule(t.module)} />
            <div className="card row gap-12" style={{ padding: '14px 16px' }}>
              <span className="s-free" style={{ width: 6, height: 40, borderRadius: 3, background: 'var(--s)', flex: 'none' }} aria-hidden />
              <span className="grow">
                <span className="t-strong">
                  {t.free_until ? `Sans cours de ${fmtTime(t.ends_at!)} à ${fmtTime(t.free_until)}` : `Plus de cours après ${fmtTime(t.ends_at!)}`}
                </span>
                <br />
                <span className="t-caption">
                  {t.free_until ? `${fmtDuration(new Date(t.free_until).getTime() - new Date(t.ends_at!).getTime())} · ` : ''}à la sortie de {t.room_label ?? 'sa salle'}
                </span>
              </span>
              <button className="icon-btn" style={{ background: 'none' }} aria-label={`Me prévenir à ${fmtTime(t.ends_at!)}`} onClick={() => void remind(t.ends_at!, t.room_label)}>
                <BellRing size={22} />
              </button>
            </div>
          </>
        )}

        {t.status === 'free' && (
          <>
            <section className="card stack gap-4 s-free" style={{ background: 'var(--s-bg)', borderRadius: 24 }}>
              <span className="t-label" style={{ color: 'var(--s)' }}>
                {t.free_until ? "Sans cours jusqu'à" : 'Plus de cours aujourd’hui'}
              </span>
              {t.free_until && <span className="t-title">{fmtTime(t.free_until)}</span>}
              <span className="t-caption">
                {t.free_until ? `Encore ${fmtDuration(new Date(t.free_until).getTime() - now.getTime())}. ` : ''}
                Il est peut-être au bureau ou en salle des profs : son emploi du temps ne dit pas où.
              </span>
            </section>
            <div className="mini-row">
              <Mini label="Dernier cours" big={t.last_room_label ?? '—'} sub={t.last_ends_at ? `fini à ${fmtTime(t.last_ends_at)}` : "pas encore aujourd'hui"} />
              <Mini
                label="Prochain cours"
                big={t.next_room_label ?? '—'}
                sub={t.next_starts_at ? `${relDay(t.next_starts_at, now) === "aujourd'hui" ? 'à' : relDay(t.next_starts_at, now)} ${fmtTime(t.next_starts_at)}` : 'aucun'}
                to={t.next_room_id ? `/salle/${encodeURIComponent(t.next_room_id)}` : undefined}
                highlight
              />
            </div>
          </>
        )}

        {t.status === 'off' && (
          <>
            {t.next_starts_at ? (
              <RoomCard
                label="Prochain cours"
                title={`${cap(relDay(t.next_starts_at, now))} · ${fmtTime(t.next_starts_at)}`}
                room={t.next_room_label}
                roomId={t.next_room_id}
                building={t.next_building_id}
                floor={null}
                extra={shortModule(t.next_module)}
              />
            ) : (
              <div className="card t-muted">Aucun cours prévu dans les 3 prochaines semaines.</div>
            )}
            {monday && week.length > 0 && (
              <section className="stack gap-8">
                <h2 className="t-h2">{monday === mondayOf(now) ? 'Cette semaine' : `Semaine du ${relDay(atParis(monday, '12:00'), now)}`}</h2>
                <div className="list-card">
                  {weekSummary(week, monday).map((d) => (
                    <div key={d.day} className="list-item">
                      <span className="t-strong" style={{ width: 64, flex: 'none' }}>
                        {d.label}
                      </span>
                      <span className={d.items.length ? '' : 't-muted'}>{d.items.length ? d.items.join(' · ') : 'Pas de cours'}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
            <button className="btn btn-secondary block" onClick={toggleFollow}>
              {followed ? `Ne plus suivre ${t.name}` : `Suivre ${t.name}`}
            </button>
          </>
        )}

        {t.status !== 'off' && (
          <section className="mt-8" aria-live="polite">
            <div className="day-nav">
              <div className="day-nav-title">
                <h2 className="t-h2">{dayTitle(shown, todayKey)}</h2>
                <span className="t-caption">{fmtLongDay(atParis(shown, '12:00'))}</span>
              </div>
              <div className="day-nav-actions">
                {shown !== todayKey && (
                  <button className="day-nav-today" onClick={() => setDay(null)}>
                    Aujourd'hui
                  </button>
                )}
                <button
                  className="icon-btn day-nav-arrow"
                  aria-label={`Jour précédent : ${fmtLongDay(atParis(prevDay, '12:00'))}`}
                  disabled={prevDay < bounds.min}
                  onClick={() => setDay(prevDay === todayKey ? null : prevDay)}
                >
                  <ChevronLeft size={20} aria-hidden />
                </button>
                <button
                  className="icon-btn day-nav-arrow"
                  aria-label={`Jour suivant : ${fmtLongDay(atParis(nextDay, '12:00'))}`}
                  disabled={nextDay > bounds.max}
                  onClick={() => setDay(nextDay === todayKey ? null : nextDay)}
                >
                  <ChevronRight size={20} aria-hidden />
                </button>
              </div>
            </div>
            {!loaded ? (
              <div className="skeleton" style={{ height: 96, borderRadius: 12 }} />
            ) : plan.length ? (
              <DayPlan segments={plan} />
            ) : (
              <p className="day-empty s-free">{shown === todayKey ? "Pas de cours aujourd'hui" : 'Pas de cours ce jour-là'}</p>
            )}
          </section>
        )}
      </div>
    </main>
  )
}

function heroBlob(t: TeacherStatus): string {
  const b = t.building_id ?? t.next_building_id
  return b ? `var(--color-building-${b === 'CHIMIE' ? 'chimie' : b.toLowerCase()})` : 'var(--color-accent-lime)'
}

function RoomCard(p: {
  label: string
  title?: string
  room: string | null
  roomId: string | null
  building: TeacherStatus['building_id']
  floor: number | null
  extra: string
}) {
  const b = p.building ? BUILDINGS[p.building] : null
  return (
    <section className={`hero room-hero ${b?.cls ?? ''}`} style={{ background: b ? 'var(--b)' : 'var(--color-bg-ink)', borderRadius: 24 }}>
      <span className="shape circle" style={{ width: 130, height: 130, right: -30, top: -40, background: 'rgb(255 255 255 / .16)' }} />
      <span className="t-label" style={{ color: 'var(--color-accent-lime)' }}>
        {p.label}
      </span>
      <div className={p.title ? 't-h2' : 't-title'} style={{ margin: '4px 0' }}>
        {p.title ?? p.room ?? 'Salle non précisée'}
      </div>
      <div className="sub" style={{ fontSize: 13 }}>
        {[p.title ? p.room : null, b ? `Bât. ${b.short}` : null, p.floor != null ? floorShort(p.floor) : null, p.extra].filter(Boolean).join(' · ')}
      </div>
      {p.roomId && (
        <Link to={`/salle/${encodeURIComponent(p.roomId)}`} className="btn btn-primary btn-sm mt-8 room-hero-link">
          Voir la salle <ArrowRight size={16} aria-hidden />
        </Link>
      )}
    </section>
  )
}

/** Petite carte « Dernier cours » / « Prochain cours » ; cliquable quand la salle est connue. */
function Mini({ label, big, sub, to, highlight }: { label: string; big: string; sub: string; to?: string; highlight?: boolean }) {
  const body = (
    <>
      <span className="t-label t-muted mini-label">{label}</span>
      <span className="t-h2 mini-big">{big}</span>
      <span className="t-caption">{sub}</span>
      {to && (
        <span className="mini-go">
          Voir la salle <ArrowRight size={14} aria-hidden />
        </span>
      )}
    </>
  )
  return to ? (
    <Link to={to} className={`card mini ${highlight ? 'is-highlight' : ''}`} aria-label={`${label} : ${big}, ${sub}. Voir la salle`}>
      {body}
    </Link>
  ) : (
    <div className="card mini">{body}</div>
  )
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
