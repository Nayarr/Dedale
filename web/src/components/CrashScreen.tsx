import { Component, useEffect, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Bug } from 'lucide-react'
import { useOnline } from '../state/hooks'
import { flushBugQueue, type BugOrigin } from '../lib/bug'

type State = { error: Error | null }

/**
 * Écran 61 : un écran plante (erreur de rendu React) → « Oups, ça a planté », avec « Réessayer » et
 * « Signaler ce bug » (le formulaire reçoit l'écran et l'erreur). Placé autour des pages, avec la page comme
 * clé : changer d'écran remet tout à zéro.
 */
export class CrashBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }
  static getDerivedStateFromError(error: Error): State {
    return { error }
  }
  render() {
    if (this.state.error) return <CrashScreen error={this.state.error} onRetry={() => this.setState({ error: null })} />
    return this.props.children
  }
}

function CrashScreen({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const origin: BugOrigin = { path: pathname, error: `${error.name}: ${error.message}\n${error.stack ?? ''}` }
  return (
    <main className="screen bug-error" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="pad stack gap-12 bug-error-body" role="alert">
        <span className="bug-badge" aria-hidden>
          <Bug size={44} strokeWidth={1.8} />
        </span>
        <h1 className="t-title">Oups, ça a planté</h1>
        <p className="t-muted" style={{ margin: 0 }}>
          Cet écran n’a pas pu s’afficher. Réessaie ; si ça recommence, signale-le : on joint ce qu’il faut pour corriger.
        </p>
      </div>
      <div className="pad stack gap-10">
        <button className="btn btn-primary block" onClick={onRetry}>
          Réessayer
        </button>
        <button className="btn btn-secondary block" onClick={() => navigate('/moi/bug', { state: origin })}>
          Signaler ce bug
        </button>
      </div>
    </main>
  )
}

/** Envoie les signalements faits hors ligne dès que la connexion revient (et au lancement). */
export function useBugQueueFlush() {
  const online = useOnline()
  useEffect(() => {
    if (online) void flushBugQueue().catch(() => {})
  }, [online])
}
