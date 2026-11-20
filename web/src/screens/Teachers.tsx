import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Search, Star, X } from 'lucide-react'
import { api } from '../lib/api'
import { TEACHER_PILL, teacherRow } from '../lib/teachers'
import { initials } from '../lib/rooms'
import type { TeacherStatus } from '../lib/types'
import { useNow } from '../state/hooks'
import { useSettings } from '../state/settings'
import { useSite } from '../state/site'
import { Banner, StatusPill } from '../components/ui'

/** Écran 29 : recherche de prof + profs suivis. */
export function Teachers() {
  const now = useNow(60_000)
  const { name: selected } = useParams()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const [settings] = useSettings()
  const { online } = useSite()
  const [results, setResults] = useState<TeacherStatus[] | null>(null)
  const [followed, setFollowed] = useState<TeacherStatus[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (q.trim().length < 2) return setResults(null)
    let cancelled = false
    const t = setTimeout(() => {
      api
        .teacherStatus({ query: q })
        .then((r) => {
          if (!cancelled) {
            setResults(r)
            setError(null)
          }
        })
        .catch((e) => !cancelled && setError((e as Error).message))
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [q, online])

  const follows = settings.followedTeachers
  const minute = Math.floor(now.getTime() / 60_000)
  useEffect(() => {
    if (follows.length === 0) return setFollowed([])
    api
      .teacherStatus({ names: follows })
      .then(setFollowed)
      .catch(() => setFollowed(null))
  }, [follows, minute, online])

  return (
    <main className="screen">
      <div className="pad">
        <span className="t-caption">D'après les emplois du temps Formadep</span>
        <h1 className="t-title" style={{ marginTop: 4 }}>
          Trouver un prof
        </h1>
      </div>
      <div className="pad stack gap-12 mt-16">
        <label className="input" style={{ minHeight: 52 }}>
          <Search size={20} aria-hidden className="t-muted" />
          <input
            type="search"
            placeholder="Nom du prof (ex. MARTIN)"
            aria-label="Nom du prof"
            value={q}
            autoComplete="off"
            onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}
          />
          {q && (
            <button className="icon-btn" style={{ width: 32, height: 32, background: 'var(--color-bg-surface-2)' }} aria-label="Effacer" onClick={() => setParams({}, { replace: true })}>
              <X size={16} />
            </button>
          )}
        </label>

        {error && <Banner kind="error">{error}</Banner>}

        {q.trim().length >= 2 && results && (
          <>
            <span className="t-label t-muted">
              {results.length === 0 ? 'Aucun prof trouvé' : `${results.length} résultat${results.length > 1 ? 's' : ''}`}
            </span>
            <TeacherList items={results} now={now} selected={selected} q={q} />
          </>
        )}
        {q.trim().length === 1 && <span className="help">Tape au moins 2 lettres.</span>}

        <h2 className="t-h2 row gap-8 section-title" style={{ marginBottom: 0 }}>
          <Star size={18} aria-hidden /> Profs suivis
        </h2>
        {follows.length === 0 ? (
          <p className="t-caption" style={{ margin: 0 }}>
            Touche l'étoile sur la fiche d'un prof pour le retrouver ici.
          </p>
        ) : followed ? (
          <TeacherList items={followed} now={now} selected={selected} q={q} />
        ) : (
          <p className="t-caption">Chargement…</p>
        )}

        <Banner kind="info">Un prof « pas en cours » peut être au bureau, en réunion ou absent : c'est son emploi du temps, pas sa position.</Banner>
      </div>
    </main>
  )
}

function TeacherList({ items, now, selected, q }: { items: TeacherStatus[]; now: Date; selected?: string; q: string }) {
  return (
    <ul className="room-list">
      {items.map((t) => {
        const row = teacherRow(t, now)
        const pill = TEACHER_PILL[t.status]
        const search = q ? `?q=${encodeURIComponent(q)}` : ''
        return (
          <li key={t.name}>
            <Link
              to={`/profs/${encodeURIComponent(t.name)}${search}`}
              className="room-row"
              aria-current={selected && decodeURIComponent(selected) === t.name ? 'page' : undefined}
            >
              <span className="avatar" style={{ width: 44, height: 44, fontSize: 14, color: 'var(--color-accent-lime)', boxShadow: 'none' }} aria-hidden>
                {initials(t.name)}
              </span>
              <span className="info">
                <span className="t-code">{t.name}</span>
                <br />
                <span className="t-caption">{row.detail}</span>
              </span>
              <span className="status">
                <StatusPill state={pill.state} label={pill.label} />
                <span className="t-caption">{row.time}</span>
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
