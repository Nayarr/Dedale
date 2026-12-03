/**
 * Envoi des notifications push de changement de cours (après chaque récupération).
 * Clés VAPID : VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto: ou https:). Sans elles, rien n'est envoyé.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { byDevice, messageFor, type PushTarget } from "./changes.js";

export async function sendPendingPushes(db: SupabaseClient, now = new Date()): Promise<{ sent: number; gone: number; failed: number }> {
  const stats = { sent: 0, gone: 0, failed: 0 };
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;

  // les changements en attente à cet instant : envoyés (ou abandonnés faute d'abonné) d'un coup
  const { data: last, error: e1 } = await db.from("class_changes").select("id").is("notified_at", null).order("id", { ascending: false }).limit(1);
  if (e1) throw e1;
  const maxId = last?.[0]?.id as number | undefined;
  if (maxId === undefined) return stats;

  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    console.error("Notifications : clés VAPID absentes, aucun envoi (les changements restent en attente)");
    return stats;
  }
  webpush.setVapidDetails(VAPID_SUBJECT || "mailto:contact@example.com", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  const { data, error } = await db.rpc("pending_push");
  if (error) throw error;
  const devices = byDevice(((data ?? []) as PushTarget[]).filter((r) => r.change_id <= maxId));
  for (const { target, changes } of devices.values()) {
    try {
      await webpush.sendNotification(
        { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
        JSON.stringify(messageFor(changes, now)),
        { TTL: 6 * 3600, urgency: "high" },
      );
      stats.sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        // abonnement expiré ou retiré par le navigateur
        await db.from("push_subscriptions").delete().eq("endpoint", target.endpoint);
        stats.gone++;
      } else {
        stats.failed++;
        console.error(`Notification non envoyée (${status ?? "?"}) : ${(e as Error).message}`);
      }
    }
  }

  const { error: e2 } = await db.from("class_changes").update({ notified_at: now.toISOString() }).is("notified_at", null).lte("id", maxId);
  if (e2) throw e2;
  return stats;
}
