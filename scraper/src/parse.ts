/**
 * Parseur des pages emploi du temps Formadep (/multi/multi_edt).
 * Les séances sont des <div class="dd"> positionnés en absolu : l'heure se déduit de left/width,
 * le jour de top (comparé aux blocs table.LayerDay).
 */
import { normalizeRoom, splitLabel } from "./label.js";

// Échelle horizontale calée sur l'image d'en-tête barre_edt2.gif : 8h00 = 106 px, 104 px par heure.
const X0 = 106;
const PX_PER_HOUR = 104;
const H0 = 8;

const DAYS = ["lun", "mar", "mer", "jeu", "ven", "sam"] as const;

export interface Promo {
  id: number;
  name: string;
}

export interface PublishedWeek {
  week: number; // n° de semaine ISO
  monday: string; // 'YYYY-MM-DD'
  button: string; // nom du bouton de postback (rptsemaines$ctlNN$ctl00)
}

export interface ClassItem {
  formadep_id: number;
  date: string; // 'YYYY-MM-DD'
  start: string; // 'HH:MM'
  end: string;
  room_raw: string;
  room_code: string | null;
  module: string;
  teacher: string;
  kind: string;
  cancelled: boolean;
  raw: string;
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Liste des promos du <select id="modpromo"> de /Extra/extra_edt?dep=X */
export function parsePromos(html: string): Promo[] {
  const select = html.match(/<select[^>]*id="modpromo"[\s\S]*?<\/select>/)?.[0] ?? "";
  return [...select.matchAll(/<option[^>]*value="(\d+)"[^>]*>([^<]*)<\/option>/g)].map((m) => ({
    id: Number(m[1]),
    name: decodeEntities(m[2]!).trim(),
  }));
}

/** Semaines publiées (boutons « 36 », « 37 »… avec title « Du lundi 31/08/26 au vendredi 04/09/26 ») */
export function parseWeeks(html: string): PublishedWeek[] {
  const out: PublishedWeek[] = [];
  for (const m of html.matchAll(/<input type="submit" name="(rptsemaines\$ctl\d+\$ctl00)" value="(\d+)" title="([^"]*)"/g)) {
    const d = m[3]!.match(/(\d\d)\/(\d\d)\/(\d\d)/);
    if (!d) continue;
    out.push({ button: m[1]!, week: Number(m[2]), monday: `20${d[3]}-${d[2]}-${d[1]}` });
  }
  return out;
}

/** Champs cachés ASP.NET nécessaires au postback */
export function parseHiddenFields(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of html.matchAll(/<input type="hidden" name="(__[A-Z]+)" id="__[A-Z]+" value="([^"]*)"/g)) {
    out[m[1]!] = decodeEntities(m[2]!);
  }
  return out;
}

export function pxToTime(x: number): string {
  const minutes = Math.round(((x - X0) / PX_PER_HOUR) * 4) * 15 + H0 * 60;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function addDays(isoDate: string, n: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Séances d'une page semaine. monday = lundi de la semaine affichée ('YYYY-MM-DD'). */
export function parseWeek(html: string, monday: string): ClassItem[] {
  const days: { top: number; bottom: number; date: string }[] = [];
  const dayRe = /height:(\d+)px;\s*left:\s*4px;\s*top:(\d+)px;[^>]*><table class='LayerDay'[\s\S]*?danstab'>([a-z]+)\.<BR>(\d\d)\/(\d\d)/g;
  for (const m of html.matchAll(dayRe)) {
    const idx = DAYS.indexOf(m[3] as (typeof DAYS)[number]);
    if (idx < 0) continue;
    const top = Number(m[2]);
    days.push({ top, bottom: top + Number(m[1]), date: addDays(monday, idx) });
  }

  // Séances de la promo : <div class="dd" id="Layer156810T1G00" …>, ou sans groupe pour un cours de toute la promo
  // (amphi) : id="Layer167127T0"
  const ddRe =
    /<div class="dd" id="Layer(\d+)T\d+(?:G\d+)?[^"]*" style="[^"]*?width:(\d+)px;[^"]*?left:\s*(\d+)px;background-color:\s*#[0-9A-Fa-f]+;\s*top:(\d+)px;[^"]*">([\s\S]*?)<\/div>/g;
  // Séances mutualisées (icône éclair, ex. un cours FI3A suivi aussi par FA3A) : <div class='flash' id="LayerFlash27837" …>.
  // Autre numérotation que les « Layer » : stockées avec un id négatif pour ne jamais se mélanger.
  const flashRe =
    /<div class='flash' id="LayerFlash(\d+)" style="[^"]*?width:(\d+)px;[^"]*?left:\s*(\d+)px;[^"]*?top:(\d+)px;[^"]*">([\s\S]*?)<\/div>/g;
  const blocks = [
    ...[...html.matchAll(ddRe)].map((m) => ({ id: Number(m[1]), m })),
    ...[...html.matchAll(flashRe)].map((m) => ({ id: -Number(m[1]), m })),
  ];
  const seen = new Set<number>();
  const out: ClassItem[] = [];
  for (const { id, m } of blocks) {
    if (seen.has(id)) continue; // chaque bloc « dd » est présent en double dans le HTML
    seen.add(id);
    const width = Number(m[2]);
    const left = Number(m[3]);
    const top = Number(m[4]);
    const day = days.find((d) => top >= d.top && top < d.bottom);
    if (!day) continue;

    const text = decodeEntities(m[5]!.replace(/<br\s*\/?>/gi, "|").replace(/<[^>]+>/g, "")).trim();
    const label = splitLabel(text);
    const base = {
      formadep_id: id,
      date: day.date,
      start: pxToTime(left),
      end: pxToTime(left + width + 1),
      module: label.module,
      teacher: label.teacher,
      kind: label.kind,
      cancelled: label.cancelled,
      raw: text,
    };
    // Bloc trop étroit dans Formadep (ex. 11:30 -> 11:30) : séance de durée nulle, ignorée.
    // Sinon la contrainte ends_at > starts_at fait rejeter toute la semaine de la promo.
    if (base.end <= base.start) continue;
    const rooms = label.rooms.length ? label.rooms : [""];
    for (const room of rooms) out.push({ ...base, room_raw: room, room_code: room ? normalizeRoom(room) : null });
  }
  return out;
}
