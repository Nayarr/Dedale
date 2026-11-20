import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { useAuth } from '../state/auth'
import { api, errorMessage } from '../lib/api'
import { initials } from '../lib/rooms'

export const onboardedKey = (uid: string) => `sr:onboarded:${uid}`

/** Écran 03 : choisir (ou modifier) son pseudo. */
export function Pseudo({ editing = false }: { editing?: boolean }) {
  const { session, profile, setProfile } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState(() => (editing ? (profile?.display_name ?? '') : suggest(profile?.display_name ?? '')))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // le profil arrive parfois après le premier rendu : on pré-remplit dès qu'il est là
  const [prefilled, setPrefilled] = useState(Boolean(name))
  if (!prefilled && profile) {
    setPrefilled(true)
    setName(editing ? profile.display_name : suggest(profile.display_name))
  }
  const trimmed = name.trim()
  const valid = trimmed.length >= 2 && trimmed.length <= 32

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!session || !valid) return
    setBusy(true)
    setError(null)
    try {
      setProfile(await api.setDisplayName(session.user.id, trimmed))
      try {
        localStorage.setItem(onboardedKey(session.user.id), '1')
      } catch {
        /* rien */
      }
      navigate(editing ? '/moi' : '/', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="screen no-tabs">
      {editing && (
        <div>
          <button className="back" onClick={() => navigate(-1)}>
            <ChevronLeft size={22} aria-hidden /> Moi
          </button>
        </div>
      )}
      <form className="pad stack gap-16 mt-16" onSubmit={submit} style={{ flex: 1 }}>
        <h1 className="t-title">Comment t'appeler ?</h1>
        <p className="t-muted" style={{ margin: 0 }}>
          Ton pseudo est visible quand tu annonces une présence dans une salle. Ton adresse e-mail, jamais.
        </p>
        <div className="field mt-8">
          <label htmlFor="pseudo">Pseudo</label>
          <div className="input">
            <input id="pseudo" value={name} maxLength={32} autoComplete="nickname" onChange={(e) => setName(e.target.value)} aria-describedby="pseudo-help" />
          </div>
          <span id="pseudo-help" className={`help ${error ? 'error' : ''}`}>
            {error ?? 'Entre 2 et 32 caractères. Modifiable plus tard.'}
          </span>
        </div>
        <div className="card row gap-12">
          <span className="avatar">{initials(trimmed || '?')}</span>
          <div>
            <div className="t-caption">Aperçu pour les autres</div>
            <div className="t-strong">{trimmed || '…'} · groupe de 3 · INFO-016</div>
          </div>
        </div>
        <div className="spacer" />
        <button className="btn btn-primary block" disabled={busy || !valid}>
          {editing ? 'Enregistrer' : "C'est parti"}
        </button>
      </form>
    </main>
  )
}

/** « prenom.nom » (pseudo par défaut tiré de l'e-mail) -> « Prenom » */
function suggest(defaultName: string): string {
  const first = defaultName.split(/[._-]/)[0] ?? ''
  return first ? first[0].toUpperCase() + first.slice(1) : ''
}
