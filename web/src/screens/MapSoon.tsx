import { Link } from 'react-router-dom'
import { Map } from 'lucide-react'
import { BUILDINGS, BUILDING_ORDER } from '../lib/rooms'
import { useSite } from '../state/site'
import { useFilters } from '../state/filters'

/** Carte : en attente des plans d'étage. En attendant, le nombre de salles libres par bâtiment. */
export function MapSoon() {
  const { data } = useSite()
  const { setBuilding } = useFilters()
  const free = (b: string) => (data?.statuses ?? []).filter((s) => s.building_id === b && s.status === 'free').length
  return (
    <main className="screen pad stack gap-16">
      <h1 className="t-title">Carte</h1>
      <section className="hero stack gap-8">
        <span className="shape circle" style={{ width: 160, height: 160, right: -40, top: -50, background: 'var(--color-accent-lime)' }} />
        <Map size={28} aria-hidden />
        <p className="t-sub" style={{ margin: 0, maxWidth: 240 }}>
          La carte du site arrive avec les plans des bâtiments.
        </p>
      </section>
      <ul className="room-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
        {BUILDING_ORDER.map((b) => (
          <li key={b}>
            <Link
              to="/"
              onClick={() => setBuilding(b)}
              aria-label={`Voir les salles libres du bâtiment ${BUILDINGS[b].short}`}
              className={`hero ${BUILDINGS[b].cls}`}
              style={{ display: 'block', background: 'var(--b)', textDecoration: 'none', minHeight: 110 }}
            >
              <span className="hero-count" style={{ fontSize: 40 }}>
                {data ? free(b) : '…'}
              </span>
              <br />
              <span className="t-strong">{BUILDINGS[b].short} · libres</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
