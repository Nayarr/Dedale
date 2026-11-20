import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ChevronLeft, Mail } from 'lucide-react'
import { Logo } from '../components/Logo'
import { supabase, configured } from '../lib/supabase'
import { errorMessage } from '../lib/api'
import { Banner, Shapes } from '../components/ui'

const RESEND_DELAY = 60
const LAST_EMAIL = 'sr:last-email'

/** Écrans 01 (adresse e-mail) et 02 (code à 6 chiffres). */
export function Login() {
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem(LAST_EMAIL) ?? ''
    } catch {
      return ''
    }
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  async function sendCode(e?: FormEvent) {
    e?.preventDefault()
    const addr = email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) return setError('Adresse e-mail invalide.')
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.signInWithOtp({ email: addr, options: { shouldCreateUser: true } })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    try {
      localStorage.setItem(LAST_EMAIL, addr)
    } catch {
      /* rien */
    }
    setEmail(addr)
    setStep('code')
    setCooldown(RESEND_DELAY)
  }

  if (step === 'code')
    return (
      <CodeStep
        email={email}
        cooldown={cooldown}
        onBack={() => {
          setStep('email')
          setError(null)
        }}
        onResend={() => void sendCode()}
      />
    )

  return (
    <main className="screen no-tabs" style={{ paddingTop: 0 }}>
      <section className="auth-hero">
        <Shapes variant="auth" />
        <div className="row gap-12">
          <span style={{ borderRadius: 16, boxShadow: '0 0 0 1px rgb(255 255 255 / .18)' }}>
            <Logo size={64} />
          </span>
          <span className="t-title">Dédale</span>
        </div>
        <h1 className="t-display" style={{ marginTop: 20 }}>
          Trouve une salle libre à l'IUT.
        </h1>
        <p style={{ opacity: 0.75, margin: '12px 0 0' }}>
          Site de Vitry · Info, R&amp;T, Chimie, GEA. Vois les salles sans cours, annonce où tu travailles, préviens les autres.
        </p>
      </section>
      <form className="pad stack gap-16 mt-24" onSubmit={sendCode} noValidate>
        {!configured && <Banner kind="error">Configuration manquante : renseigne VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY.</Banner>}
        <div className="field">
          <label htmlFor="email">Adresse e-mail universitaire</label>
          <div className="input">
            <Mail size={20} aria-hidden className="t-muted" />
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="prenom.nom@etu.u-pec.fr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-describedby="email-help"
              aria-invalid={Boolean(error)}
            />
          </div>
          <span id="email-help" className={`help ${error ? 'error' : ''}`} role={error ? 'alert' : undefined}>
            {error ?? 'Seules les adresses UPEC sont acceptées.'}
          </span>
        </div>
        <button className="btn btn-primary block" disabled={busy || !email}>
          {busy ? 'Envoi…' : 'Recevoir mon code'}
        </button>
      </form>
      <div className="spacer" />
      <p className="pad t-caption" style={{ textAlign: 'center' }}>
        Pas de mot de passe : on t'envoie un code à 6 chiffres. Ton e-mail n'est jamais affiché aux autres.
      </p>
    </main>
  )
}

function CodeStep({ email, cooldown, onBack, onResend }: { email: string; cooldown: number; onBack: () => void; onResend: () => void }) {
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const refs = useRef<(HTMLInputElement | null)[]>([])

  useEffect(() => refs.current[0]?.focus(), [])

  async function verify(code: string) {
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' })
    setBusy(false)
    if (error) {
      setError(/expired|invalid/i.test(error.message) ? 'Code incorrect ou expiré.' : errorMessage(error))
      setDigits(Array(6).fill(''))
      refs.current[0]?.focus()
    }
  }

  function setAt(i: number, value: string) {
    const clean = value.replace(/\D/g, '')
    if (clean.length > 1) {
      // collage du code entier
      const next = clean.slice(0, 6).split('')
      const filled = [...next, ...Array(6 - next.length).fill('')]
      setDigits(filled)
      refs.current[Math.min(next.length, 5)]?.focus()
      if (next.length === 6) void verify(next.join(''))
      return
    }
    const next = [...digits]
    next[i] = clean
    setDigits(next)
    if (clean && i < 5) refs.current[i + 1]?.focus()
    if (next.every(Boolean)) void verify(next.join(''))
  }

  const mm = Math.floor(cooldown / 60)
  const ss = String(cooldown % 60).padStart(2, '0')

  return (
    <main className="screen no-tabs">
      <div>
        <button className="back" onClick={onBack}>
          <ChevronLeft size={22} aria-hidden /> Changer d'adresse
        </button>
      </div>
      <form
        className="pad stack gap-16 mt-16"
        onSubmit={(e) => {
          e.preventDefault()
          if (digits.every(Boolean)) void verify(digits.join(''))
        }}
      >
        <h1 className="t-title">Vérifie ta boîte mail</h1>
        <p className="t-muted" style={{ margin: 0 }}>
          Code envoyé à <strong style={{ color: 'var(--color-text-primary)' }}>{email}</strong>. Il expire dans 1 heure.
        </p>
        <fieldset className="otp" style={{ border: 0, padding: 0, margin: '8px 0 0' }} aria-label="Code à 6 chiffres">
          {digits.map((d, i) => (
            <input
              key={i}
              ref={(el) => {
                refs.current[i] = el
              }}
              value={d}
              inputMode="numeric"
              autoComplete={i === 0 ? 'one-time-code' : 'off'}
              aria-label={`Chiffre ${i + 1}`}
              maxLength={i === 0 ? 6 : 1}
              onChange={(e) => setAt(i, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Backspace' && !digits[i] && i > 0) refs.current[i - 1]?.focus()
              }}
            />
          ))}
        </fieldset>
        {error && (
          <span className="help error" role="alert">
            {error}
          </span>
        )}
        <button className="btn btn-primary block" disabled={busy || !digits.every(Boolean)}>
          {busy ? 'Vérification…' : 'Valider'}
        </button>
        <button type="button" className="btn btn-text" disabled={cooldown > 0} onClick={onResend}>
          {cooldown > 0 ? `Renvoyer le code dans ${mm}:${ss}` : 'Renvoyer le code'}
        </button>
      </form>
      <div className="spacer" />
      <div className="pad">
        <Banner kind="info">Pas reçu ? Regarde dans les spams de ta messagerie UPEC.</Banner>
      </div>
    </main>
  )
}
