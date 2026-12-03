/**
 * Notifications de changement de cours : texte de la notification et choix des destinataires.
 * Les changements viennent de class_changes (détectés par ingest_week), les destinataires de pending_push().
 */
import { concerns, parseModule } from "../../web/src/lib/edt.js";

export type ChangeKind = "room" | "time" | "cancelled" | "removed" | "added";

export interface Session {
  module: string;
  starts_at: string;
  ends_at: string;
  cancelled: boolean;
  rooms: string[] | null;
}

export interface Change {
  change_id: number;
  kind: ChangeKind;
  module: string;
  starts_at: string;
  old: Session | null;
  new: Session | null;
}

export interface PushTarget extends Change {
  user_id: string;
  group_td: string | null;
  group_tp: string | null;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
}

const TZ = "Europe/Paris";
const dayFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
const timeFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

/** « aujourd'hui 10:15 », « demain 14:00 », « lun. 8 déc. 08:30 » */
export function when(iso: string, now: Date): string {
  const d = new Date(iso);
  const time = timeFmt.format(d);
  if (dayKey(d) === dayKey(now)) return `aujourd'hui ${time}`;
  if (dayKey(d) === dayKey(new Date(now.getTime() + 86_400_000))) return `demain ${time}`;
  return `${dayFmt.format(d)} ${time}`;
}

const roomsText = (s: Session | null) => (s?.rooms?.length ? s.rooms.join(" / ") : "sans salle");

/** Le changement concerne-t-il ce groupe ? (avant ou après : un cours qui change de groupe prévient les deux) */
export function concernsGroup(c: Change, td: string | null, tp: string | null): boolean {
  if (!td) return false;
  return [c.old?.module, c.new?.module, c.module].some((m) => !!m && concerns(m, td, tp));
}

/** Texte d'un changement seul */
export function describe(c: Change, now: Date): PushMessage {
  const course = parseModule(c.new?.module ?? c.old?.module ?? c.module).course;
  const tag = `cours-${c.change_id}`;
  const url = "/edt";
  switch (c.kind) {
    case "room":
      return { title: `${course} · changement de salle`, body: `${cap(when(c.starts_at, now))} : ${roomsText(c.old)} → ${roomsText(c.new)}`, url, tag };
    case "time":
      return { title: `${course} · horaire modifié`, body: `${cap(when(c.old!.starts_at, now))} → ${when(c.new!.starts_at, now)} · ${roomsText(c.new)}`, url, tag };
    case "cancelled":
      return { title: `${course} · annulé`, body: `${cap(when(c.starts_at, now))} · ${roomsText(c.old)}`, url, tag };
    case "removed":
      return { title: `${course} · retiré de l'emploi du temps`, body: `${cap(when(c.starts_at, now))} · ${roomsText(c.old)}`, url, tag };
    case "added":
      return { title: `Nouveau cours : ${course}`, body: `${cap(when(c.starts_at, now))} · ${roomsText(c.new)}`, url, tag };
  }
}

/** Une notification par appareil : le changement seul, ou un résumé s'il y en a plusieurs. */
export function messageFor(changes: Change[], now: Date): PushMessage {
  if (changes.length === 1) return describe(changes[0]!, now);
  const lines = changes.slice(0, 3).map((c) => describe(c, now).title);
  if (changes.length > 3) lines.push(`et ${changes.length - 3} autre${changes.length > 4 ? "s" : ""}`);
  return { title: `${changes.length} changements dans ton emploi du temps`, body: lines.join("\n"), url: "/edt", tag: "cours-changements" };
}

/** Regroupe les lignes de pending_push() par appareil, en ne gardant que les changements du groupe de l'étudiant */
export function byDevice(rows: PushTarget[]): Map<string, { target: PushTarget; changes: Change[] }> {
  const out = new Map<string, { target: PushTarget; changes: Change[] }>();
  for (const r of rows) {
    if (!concernsGroup(r, r.group_td, r.group_tp)) continue;
    const entry = out.get(r.endpoint) ?? { target: r, changes: [] };
    if (!entry.changes.some((c) => c.change_id === r.change_id)) entry.changes.push(r);
    out.set(r.endpoint, entry);
  }
  return out;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
