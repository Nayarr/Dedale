import { useEffect } from 'react'
import { useMedia } from './hooks'
import { useSettings, type ThemePref } from './settings'

/*
 * Mode clair / sombre. Par défaut on suit l'appareil (prefers-color-scheme) ; Moi > Apparence permet de forcer
 * l'un ou l'autre. index.html pose déjà l'attribut avant le premier rendu (pas d'éclair blanc au démarrage) ;
 * ce hook le tient à jour quand le réglage ou le mode de l'appareil change.
 */

/** couleur de la barre d'état / de la barre d'adresse : le fond de page de chaque mode */
const THEME_COLOR = { light: '#f4f1ea', dark: '#111110' } as const

export const resolveTheme = (pref: ThemePref, systemDark: boolean): 'light' | 'dark' => (pref === 'system' ? (systemDark ? 'dark' : 'light') : pref)

function apply(theme: 'light' | 'dark') {
  const root = document.documentElement
  if (root.dataset.theme === theme) return
  root.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
}

export function useThemeSync() {
  const [{ theme: pref }] = useSettings()
  const systemDark = useMedia('(prefers-color-scheme: dark)')
  const theme = resolveTheme(pref, systemDark)
  useEffect(() => {
    if (document.documentElement.dataset.theme === theme) return
    // fondu enchaîné entre les deux modes quand le navigateur sait le faire (View Transitions)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
    if (doc.startViewTransition && !reduce && document.visibilityState === 'visible') doc.startViewTransition(() => apply(theme))
    else apply(theme)
  }, [theme])
}
