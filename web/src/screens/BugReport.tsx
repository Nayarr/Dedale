import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Check, ChevronLeft, ImagePlus, Info, Plus, X } from 'lucide-react'
import { useAuth } from '../state/auth'
import { useOnline } from '../state/hooks'
import { BUG_AREAS, BUG_SCREEN_LABEL, SCREENSHOT_MAX, areaFromPath, bugContext, describeDevice, enqueueBug, sendBug, type BugArea, type BugOrigin } from '../lib/bug'
import { fmtTime } from '../lib/time'

/** Écrans 59 et 60 : signaler un bug de l'appli, puis confirmation. */
export function BugReport() {
  const { session, profile } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const online = useOnline()
  const origin = (location.state as BugOrigin | null) ?? null
  const [area, setArea] = useState<BugArea | null>(() => (origin ? areaFromPath(origin.path) : null))
  const [description, setDescription] = useState('')
  const [shot, setShot] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<null | { id: number | null; at: Date; area: BugArea }>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const shotUrl = useMemo(() => (shot ? URL.createObjectURL(shot) : null), [shot])
  useEffect(() => () => void (shotUrl && URL.revokeObjectURL(shotUrl)), [shotUrl])

  const context = bugContext(origin)
  const leave = () => (window.history.length > 1 ? navigate(-1) : navigate('/moi'))
  const canSend = !!area && description.trim().length >= 3 && !busy

  async function send() {
    if (!area || !session) return
    setBusy(true)
    setError(null)
    const draft = { area, description: description.trim(), context }
    try {
      if (!online) {
        enqueueBug(draft)
        setDone({ id: null, at: new Date(), area })
        return
      }
      const id = await sendBug(draft, session.user.id, shot)
      setDone({ id, at: new Date(), area })
    } catch {
      setError("L'envoi n'a pas marché. Réessaie dans un instant.")
    } finally {
      setBusy(false)
    }
  }

  function pick(file: File | undefined) {
    if (!file) return
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return setError('Choisis une image PNG, JPEG ou WebP.')
    if (file.size > SCREENSHOT_MAX) return setError('Image trop lourde (5 Mo au plus).')
    setError(null)
    setShot(file)
  }

  if (done)
    return (
      <main className="screen no-tabs bug-done">
        <div className="pad stack gap-12 bug-done-body" role="status">
          <span className="bug-badge lime" aria-hidden>
            <Check size={44} strokeWidth={2.2} />
          </span>
          <h1 className="t-title">{done.id ? "Merci, c'est envoyé" : 'Merci, on l’envoie bientôt'}</h1>
          <p className="t-muted" style={{ margin: 0 }}>
            {done.id
              ? 'On regarde ça au plus vite. Si on a besoin de précisions, on t’écrit sur ton adresse UPEC.'
              : 'Tu es hors ligne : ton signalement partira tout seul dès que la connexion revient.'}
          </p>
          <div className="bug-recap">
            <span className="t-strong">{done.id ? `Signalement n° ${done.id}` : 'En attente de connexion'}</span>
            <span className="t-caption">
              {BUG_SCREEN_LABEL[done.area]} · {fmtTime(done.at)}
            </span>
          </div>
        </div>
        <div className="pad">
          <button className="btn btn-primary block" onClick={leave}>
            Terminé
          </button>
        </div>
      </main>
    )

  return (
    <main className="screen no-tabs">
      <div>
        <button className="back" onClick={leave}>
          <ChevronLeft size={22} aria-hidden /> {origin ? 'Retour' : 'Moi'}
        </button>
      </div>
      <div className="pad stack gap-8 mt-8">
        <h1 className="t-title">Signaler un bug</h1>
        <p className="t-muted" style={{ margin: 0 }}>
          Quelque chose ne marche pas comme prévu ? Dis-nous ce qui s’est passé, on corrige.
        </p>
      </div>

      <div className="pad stack gap-16 mt-16 bug-form">
        <div className="stack gap-8">
          <span className="t-strong" id="bug-area">
            Où ça s’est passé ?
          </span>
          <div className="chips wrap" role="radiogroup" aria-labelledby="bug-area">
            {BUG_AREAS.map((a) => (
              <button key={a.id} className="chip" role="radio" aria-checked={area === a.id} aria-pressed={area === a.id} onClick={() => setArea(a.id)}>
                {a.label}
              </button>
            ))}
          </div>
        </div>

        <label className="field">
          <span className="t-strong">Ce qui s’est passé</span>
          <span className="input">
            <textarea
              rows={4}
              maxLength={2000}
              value={description}
              placeholder="Quand je change de jour, la liste reste vide."
              onChange={(e) => setDescription(e.target.value)}
            />
          </span>
          <span className="help">Ce que tu faisais, et ce que tu attendais.</span>
        </label>

        {shot && shotUrl ? (
          <div className="bug-shot">
            <img src={shotUrl} alt="Capture d’écran jointe" />
            <span className="grow">
              <span className="t-strong">Capture jointe</span>
              <br />
              <span className="t-caption">{shot.name}</span>
            </span>
            <button className="icon-btn" aria-label="Retirer la capture" onClick={() => setShot(null)}>
              <X size={20} />
            </button>
          </div>
        ) : (
          <button className="bug-shot is-empty" disabled={!online} onClick={() => fileInput.current?.click()}>
            <ImagePlus size={22} aria-hidden />
            <span className="grow">
              <span className="t-strong">Ajouter une capture d’écran</span>
              <br />
              <span className="t-caption">{online ? 'Facultatif, mais ça aide beaucoup' : 'Indisponible hors ligne'}</span>
            </span>
            <Plus size={22} aria-hidden />
          </button>
        )}
        <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => pick(e.target.files?.[0])} />

        <div className="bug-info">
          <Info size={20} aria-hidden />
          <span>
            <span className="t-strong">Joint automatiquement</span>
            <br />
            <span className="t-caption">
              {[
                context.path ? `Écran : ${BUG_SCREEN_LABEL[areaFromPath(context.path) ?? 'autre']}` : null,
                `Dédale ${context.version}`,
                describeDevice(context.user_agent),
                fmtTime(new Date(context.at)),
                profile ? `ton compte (${profile.display_name})` : 'ton compte',
                context.error ? 'le détail de l’erreur' : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
        </div>

        {error && (
          <p className="help error" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="spacer" />
      <div className="pad mt-16">
        <button className="btn btn-primary block" disabled={!canSend} onClick={() => void send()}>
          Envoyer le signalement
        </button>
      </div>
    </main>
  )
}
