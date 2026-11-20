import { useEffect, useState } from 'react'
import { Plus, Share, SquarePlus } from 'lucide-react'
import { Sheet } from './ui'
import { useSettings } from '../state/settings'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
}

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
const isMobile = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent)

/** Écran 04 : proposer d'ajouter l'appli à l'écran d'accueil (une fois). */
export function InstallSheet() {
  const [settings, setSettings] = useSettings()
  const [deferred, setDeferred] = useState<InstallPromptEvent | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault()
      setDeferred(e as InstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', on)
    return () => window.removeEventListener('beforeinstallprompt', on)
  }, [])

  useEffect(() => {
    if (settings.installDismissed || isStandalone() || !isMobile()) return
    const t = setTimeout(() => setOpen(true), 1500)
    return () => clearTimeout(t)
  }, [settings.installDismissed])

  const close = () => {
    setOpen(false)
    setSettings({ installDismissed: true })
  }

  const steps = isIos()
    ? [
        { Icon: Share, text: 'Touche Partager en bas de Safari' },
        { Icon: SquarePlus, text: '« Sur l\'écran d\'accueil »' },
        { Icon: Plus, text: "Touche Ajouter : l'app s'ouvre comme une vraie appli" },
      ]
    : [
        { Icon: Share, text: 'Ouvre le menu du navigateur' },
        { Icon: SquarePlus, text: '« Installer l\'application »' },
        { Icon: Plus, text: "L'app s'ouvre comme une vraie appli" },
      ]

  return (
    <Sheet open={open} onClose={close} title="Ajoute SallesResa à ton écran d'accueil">
      <ol className="stack gap-8" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {steps.map(({ Icon, text }) => (
          <li key={text} className="card row gap-12" style={{ padding: 14 }}>
            <Icon size={20} aria-hidden />
            <span>{text}</span>
          </li>
        ))}
      </ol>
      <div className="stack gap-8 mt-16">
        {deferred ? (
          <button
            className="btn btn-primary block"
            onClick={async () => {
              await deferred.prompt()
              close()
            }}
          >
            Installer
          </button>
        ) : (
          <button className="btn btn-primary block" onClick={close}>
            Compris
          </button>
        )}
        <button className="btn btn-text" onClick={close}>
          Plus tard
        </button>
      </div>
    </Sheet>
  )
}
