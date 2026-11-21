// Rappels locaux : notifications système programmées tant que l'appli est ouverte (ou en arrière-plan récent).
// Les vraies notifications push (appli fermée) demanderont un service d'envoi côté serveur.

const timers = new Map<string, ReturnType<typeof setTimeout>>()

export const notificationsSupported = () => typeof window !== 'undefined' && 'Notification' in window

export async function askPermission(): Promise<boolean> {
  if (!notificationsSupported()) return false
  if (Notification.permission === 'granted') return true
  if (Notification.permission === 'denied') return false
  return (await Notification.requestPermission()) === 'granted'
}

async function show(title: string, body: string, tag: string) {
  if (!notificationsSupported() || Notification.permission !== 'granted') return
  const reg = await navigator.serviceWorker?.getRegistration()
  if (reg) await reg.showNotification(title, { body, tag, icon: '/icon-192.png', badge: '/icon-192.png' })
  else new Notification(title, { body, tag, icon: '/icon-192.png' })
}

/** Programme (ou remplace) un rappel. Ignoré si l'heure est passée ou à plus de 12 h. */
export function schedule(id: string, at: Date, title: string, body: string) {
  cancel(id)
  const delay = at.getTime() - Date.now()
  if (delay < 0 || delay > 12 * 3600_000) return
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id)
      void show(title, body, id)
    }, delay),
  )
}

export function cancel(id: string) {
  const t = timers.get(id)
  if (t) clearTimeout(t)
  timers.delete(id)
}

export function cancelAll(prefix: string) {
  for (const id of [...timers.keys()]) if (id.startsWith(prefix)) cancel(id)
}
