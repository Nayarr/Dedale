import { useEffect, useState } from 'react'

/**
 * TEMPORAIRE : mesures d'affichage pour comprendre pourquoi la barre d'onglets flotte trop haut dans l'appli
 * installée sur iPhone. À retirer une fois le problème réglé.
 */
function probe(css: string): number {
  const el = document.createElement('div')
  el.style.cssText = `position:fixed;left:0;top:0;width:1px;visibility:hidden;pointer-events:none;${css}`
  document.body.appendChild(el)
  const h = el.getBoundingClientRect().height
  el.remove()
  return Math.round(h)
}

function measure() {
  const root = getComputedStyle(document.documentElement)
  const tab = document.querySelector('.tabbar')?.getBoundingClientRect()
  const scroll = document.querySelector('.app-scroll')?.getBoundingClientRect()
  return {
    standalone: String((navigator as { standalone?: boolean }).standalone),
    'display-mode': matchMedia('(display-mode: standalone)').matches ? 'standalone' : 'browser',
    screen: `${screen.width}×${screen.height}`,
    inner: `${innerWidth}×${innerHeight}`,
    'html client': `${document.documentElement.clientWidth}×${document.documentElement.clientHeight}`,
    visualViewport: visualViewport ? `${Math.round(visualViewport.height)} (top ${Math.round(visualViewport.offsetTop)})` : '-',
    '100vh / dvh / lvh / svh': [probe('height:100vh'), probe('height:100dvh'), probe('height:100lvh'), probe('height:100svh')].join(' / '),
    'inset fixed': probe('top:0;bottom:0;height:auto'),
    'safe top / bottom': `${probe('height:env(safe-area-inset-top)')} / ${probe('height:env(safe-area-inset-bottom)')}`,
    '--vp-gap': root.getPropertyValue('--vp-gap').trim(),
    'tabbar top / bottom': tab ? `${Math.round(tab.top)} / ${Math.round(tab.bottom)}` : '-',
    'app-scroll top / bottom': scroll ? `${Math.round(scroll.top)} / ${Math.round(scroll.bottom)}` : '-',
    dpr: String(devicePixelRatio),
  }
}

export function ScreenDebug() {
  const [m, setM] = useState(measure)
  useEffect(() => {
    const t = setTimeout(() => setM(measure()), 800) // après l'animation d'entrée de la barre
    const on = () => setM(measure())
    addEventListener('resize', on)
    return () => {
      clearTimeout(t)
      removeEventListener('resize', on)
    }
  }, [])
  return (
    <section className="card" style={{ font: '12px/1.5 ui-monospace, monospace' }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>Diagnostic écran (temporaire)</div>
      {Object.entries(m).map(([k, v]) => (
        <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <span className="t-muted">{k}</span>
          <span>{v}</span>
        </div>
      ))}
    </section>
  )
}
