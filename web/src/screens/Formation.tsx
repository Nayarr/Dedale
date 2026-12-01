import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ChevronLeft } from 'lucide-react'
import { useAuth } from '../state/auth'
import { formationLaterKey, useGroups, usePromos } from '../state/edt'
import { api, errorMessage } from '../lib/api'
import { DEPARTMENTS, DEPT_ORDER, concerns, groupCode, promoLabel, sortPromos } from '../lib/edt'
import { BUILDINGS } from '../lib/rooms'
import { addMin, atParis } from '../lib/time'
import { mondayOf } from '../lib/teachers'
import { useDesktop } from '../state/hooks'
import { Logo } from '../components/Logo'

/**
 * Écrans 39 à 41 : BUT, promo, groupe (et demi-groupe de TP).
 * À la première connexion (`first`) on peut remettre à plus tard ; depuis Moi, on modifie sa formation.
 */
export function Formation({ first = false }: { first?: boolean }) {
  const { session, profile, setProfile } = useAuth()
  const navigate = useNavigate()
  const desktop = useDesktop()
  const promos = usePromos()
  const [dept, setDept] = useState<number | null>(null)
  const [promoId, setPromoId] = useState<number | null>(profile?.promo_id ?? null)
  const [td, setTd] = useState<string | null>(profile?.group_td ?? null)
  const [tp, setTp] = useState<string | null>(profile?.group_tp ?? null)
  const [step, setStep] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const groups = useGroups(promoId)
  const group = groups?.find((g) => g.td === td) ?? null

  // formation déjà choisie : on repart de son BUT
  useEffect(() => {
    if (dept == null && promos && profile?.promo_id) setDept(promos.find((p) => p.id === profile.promo_id)?.department_id ?? null)
  }, [promos, profile?.promo_id, dept])

  const deptPromos = useMemo(() => sortPromos((promos ?? []).filter((p) => p.department_id === dept)), [promos, dept])

  // nombre de cours cette semaine pour le groupe choisi (aperçu)
  const [weekCount, setWeekCount] = useState<number | null>(null)
  useEffect(() => {
    setWeekCount(null)
    if (promoId == null || !td) return
    const monday = atParis(mondayOf(new Date()), '00:00')
    let alive = true
    api
      .promoClasses(promoId, monday, addMin(monday, 7 * 24 * 60))
      .then((cl) => alive && setWeekCount(cl.filter((c) => !c.cancelled && concerns(c.module, td, tp)).length))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [promoId, td, tp])

  const later = () => {
    if (session)
      try {
        localStorage.setItem(formationLaterKey(session.user.id), '1')
      } catch {
        /* rien */
      }
    if (first) navigate('/', { replace: true })
    window.dispatchEvent(new Event('sr:formation-later'))
  }

  async function save() {
    if (!session || promoId == null || !td) return
    setBusy(true)
    setError(null)
    try {
      setProfile(await api.setFormation(session.user.id, { promo_id: promoId, group_td: td, group_tp: group?.tps.length ? tp : null }))
      navigate('/edt', { replace: true })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const back = () => (step > 1 ? setStep(step - 1) : navigate(-1))
  const canNext = step === 1 ? dept != null : step === 2 ? promoId != null : !!td
  const promoName = promos?.find((p) => p.id === promoId)?.name ?? ''
  const deptInfo = dept != null ? DEPARTMENTS[dept] : null

  const body = (
    <div className="onb-form stack gap-16">
      {(step > 1 || !first) && (
        <div>
          <button className="back" style={{ paddingLeft: 0 }} onClick={back}>
            <ChevronLeft size={22} aria-hidden /> Retour
          </button>
        </div>
      )}
      <div className="stack gap-8">
        <div className="onb-steps" aria-hidden>
          {[1, 2, 3].map((i) => (
            <span key={i} className={i <= step ? 'is-done' : ''} />
          ))}
        </div>
        <span className="t-caption">Étape {step} sur 3</span>
      </div>
      <div className="stack gap-8">
        <h1 className="t-title">{step === 1 ? 'Tu es en quel BUT ?' : step === 2 ? 'Ta promo' : 'Ton groupe'}</h1>
        <p className="t-muted" style={{ margin: 0 }}>
          {step === 1
            ? "Pour t'afficher ton emploi du temps. Tu pourras le changer dans Moi."
            : step === 2
              ? (deptInfo?.label ?? '')
              : `${deptInfo?.short ? `BUT ${deptInfo.short} · ` : ''}${promoLabel(promoName).label}`}
        </p>
      </div>

      {step === 1 && (
        <div className="stack gap-10" role="radiogroup" aria-label="BUT">
          {DEPT_ORDER.map((id) => [id, DEPARTMENTS[id]] as const).map(([id, d]) => (
            <Option
              key={id}
              selected={dept === Number(id)}
              onClick={() => {
                if (dept !== Number(id)) {
                  setPromoId(null)
                  setTd(null)
                  setTp(null)
                }
                setDept(Number(id))
              }}
              lead={<span className={`onb-square ${BUILDINGS[d.building].cls}`} />}
              title={d.label}
              sub={d.sub}
            />
          ))}
        </div>
      )}

      {step === 2 && (
        <div className="stack gap-10" role="radiogroup" aria-label="Promo">
          {promos === null && <div className="skeleton" style={{ height: 180, borderRadius: 20 }} />}
          {deptPromos.map((p) => {
            const l = promoLabel(p.name)
            return (
              <Option
                key={p.id}
                selected={promoId === p.id}
                onClick={() => {
                  if (promoId !== p.id) {
                    setTd(null)
                    setTp(null)
                  }
                  setPromoId(p.id)
                }}
                lead={<span className="onb-badge">{l.year ?? '·'}</span>}
                title={l.label}
                sub={p.name}
              />
            )
          })}
        </div>
      )}

      {step === 3 && (
        <div className="stack gap-16">
          {groups === null ? (
            <div className="skeleton" style={{ height: 120, borderRadius: 20 }} />
          ) : groups.length === 0 ? (
            <p className="card t-muted" style={{ margin: 0 }}>
              Aucun cours récupéré pour cette promo pour l'instant : impossible de proposer ses groupes.
            </p>
          ) : (
            <>
              <div className="stack gap-8">
                <span className="t-strong">Groupe de TD</span>
                <div className="onb-choices" role="radiogroup" aria-label="Groupe de TD">
                  {groups.map((g) => (
                    <button
                      key={g.td}
                      role="radio"
                      aria-checked={td === g.td}
                      className="onb-choice"
                      onClick={() => {
                        setTd(g.td)
                        setTp(null)
                      }}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>
              {group && group.tps.length > 0 && (
                <div className="stack gap-8">
                  <span className="t-strong">Demi-groupe de TP</span>
                  <div className="onb-choices" role="radiogroup" aria-label="Demi-groupe de TP">
                    {group.tps.map((t) => (
                      <button key={t.tp} role="radio" aria-checked={tp === t.tp} className="onb-choice" onClick={() => setTp(t.tp)}>
                        {t.label}
                      </button>
                    ))}
                    <button role="radio" aria-checked={tp === null} className="onb-choice is-wide" onClick={() => setTp(null)}>
                      Je ne sais pas
                    </button>
                  </div>
                </div>
              )}
              {td && (
                <div className="onb-preview">
                  <span className="onb-code">{groupCode(td, group?.tps.length ? tp : null)}</span>
                  <span className="grow">
                    <span className="t-strong">{weekCount == null ? '…' : `${weekCount} cours cette semaine`}</span>
                    <br />
                    <span className="t-caption">Code Formadep de ton groupe</span>
                  </span>
                </div>
              )}
            </>
          )}
          {error && (
            <p className="help error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}

      <div className="spacer" />
      <div className="stack gap-8">
        {step < 3 ? (
          <button className="btn btn-primary block" disabled={!canNext} onClick={() => setStep(step + 1)}>
            Continuer
          </button>
        ) : (
          <button className="btn btn-primary block" disabled={!canNext || busy} onClick={() => void save()}>
            {first ? 'Voir mon emploi du temps' : 'Enregistrer'}
          </button>
        )}
        {first && (
          <button className="btn btn-text" onClick={later}>
            Plus tard
          </button>
        )}
      </div>
    </div>
  )

  if (desktop)
    return (
      <main className="onb-desktop">
        <section className="onb-hero">
          <span className="shape circle" style={{ width: 420, height: 420, right: -140, top: -120, background: 'var(--color-accent-lime)' }} />
          <span className="shape circle" style={{ width: 300, height: 300, right: -60, bottom: -90, background: 'var(--color-building-info)' }} />
          <div className="row gap-12">
            <Logo size={64} />
            <span className="t-title">Dédale</span>
          </div>
          <h2 className="t-display">Ton emploi du temps, au même endroit.</h2>
          <p style={{ opacity: 0.75, maxWidth: 520 }}>Site de Vitry · Info, R&T, Chimie, GEA. Vois les salles sans cours, annonce où tu travailles, préviens les autres.</p>
        </section>
        <section className="onb-side">{body}</section>
      </main>
    )
  return <main className="screen no-tabs onb-mobile">{body}</main>
}

function Option({ selected, onClick, lead, title, sub }: { selected: boolean; onClick: () => void; lead: React.ReactNode; title: string; sub?: string }) {
  return (
    <button role="radio" aria-checked={selected} className="onb-option" onClick={onClick}>
      {lead}
      <span className="grow">
        <span className="t-strong">{title}</span>
        {sub && (
          <>
            <br />
            <span className="t-caption">{sub}</span>
          </>
        )}
      </span>
      {selected && (
        <span className="onb-check" aria-hidden>
          <Check size={16} strokeWidth={3} />
        </span>
      )}
    </button>
  )
}
