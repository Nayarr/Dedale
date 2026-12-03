// Notifications push des changements de cours (appli fermée) : abonnement Web Push du navigateur,
// enregistré dans push_subscriptions ; le scraper envoie la notification quand un cours du groupe change.
import { supabase } from './supabase'

const VAPID = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined

export const pushSupported = () =>
  !!VAPID && typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** service worker actif, ou null (mode dev sans service worker, navigateur trop ancien) */
async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupported()) return null
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), 4000))
  return Promise.race([navigator.serviceWorker.ready, timeout])
}

export async function isSubscribed(): Promise<boolean> {
  const reg = await registration()
  return !!(await reg?.pushManager.getSubscription())
}

/** Abonne cet appareil ; false si impossible (pas de service worker, refus). */
export async function subscribe(): Promise<boolean> {
  const reg = await registration()
  if (!reg) return false
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64Url(VAPID!) }))
  const json = sub.toJSON()
  const { error } = await supabase
    .from('push_subscriptions')
    .upsert({ endpoint: sub.endpoint, p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' }, { onConflict: 'endpoint' })
  if (error) {
    await sub.unsubscribe()
    throw error
  }
  return true
}

export async function unsubscribe(): Promise<void> {
  const reg = await registration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe()
}

function base64Url(s: string): Uint8Array<ArrayBuffer> {
  const b = atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(b, (c) => c.charCodeAt(0))
}
