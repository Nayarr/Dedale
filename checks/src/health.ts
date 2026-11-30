/**
 * Health check : vérifie que l'API répond et qu'elle renvoie les données dont l'appli a besoin.
 * Sortie : rapport lisible + code de sortie 1 s'il y a au moins une erreur (fait échouer le job GitHub).
 *
 *   npm run health                 (local : lit `supabase status`)
 *   SUPABASE_URL=… SUPABASE_ANON_KEY=… SUPABASE_SERVICE_ROLE_KEY=… npm run health   (production)
 *
 * Période de cours (« aucune séance » = erreur) : calendrier officiel des vacances de la zone C,
 * sauf si HEALTH_SCHOOL_PERIOD=true|false force le résultat (voir calendar.ts).
 */
import { anonClient, env, serviceClient } from "./env.js";
import { resolveSchoolPeriod } from "./calendar.js";

export type Level = "ok" | "warn" | "error";
export interface Check {
  name: string;
  level: Level;
  detail: string;
}

export interface HealthReport {
  rooms: { total: number; bookable: number };
  last_scrape: { status: string; finished_at: string | null; error: string | null } | null;
  last_ok_scrape_age_hours: number | null;
  classes_by_department: { department: number; name: string; this_week: number; next_week: number }[];
  room_mapping: { with_room: number; mapped: number; ratio: number | null };
  unknown_rooms_last_7_days: string[];
  live_presences: number;
  announcements: number;
}

// Seuils. Le scraping tourne 3x/jour en semaine + dimanche soir : l'écart max normal est
// vendredi 17h -> dimanche 18h, soit ~49h.
export const THRESHOLDS = {
  minRooms: 40,
  maxScrapeAgeHours: 50,
  minMappingRatio: 0.7,
};

/** Analyse du rapport SQL (fonction pure, testée sans réseau) */
export function evaluate(r: HealthReport, opts: { schoolPeriod?: boolean; schoolPeriodReason?: string } = {}): Check[] {
  const checks: Check[] = [];
  const add = (name: string, level: Level, detail: string) => checks.push({ name, level, detail });

  add("salles", r.rooms.total >= THRESHOLDS.minRooms ? "ok" : "error",
    `${r.rooms.total} salles actives dont ${r.rooms.bookable} réservables (min ${THRESHOLDS.minRooms})`);

  if (r.last_ok_scrape_age_hours === null) add("scraping", "error", "aucun scraping réussi");
  else add("scraping", r.last_ok_scrape_age_hours <= THRESHOLDS.maxScrapeAgeHours ? "ok" : "error",
    `dernier scraping réussi il y a ${r.last_ok_scrape_age_hours} h (max ${THRESHOLDS.maxScrapeAgeHours} h)`);

  if (r.last_scrape?.status === "error") add("dernier scraping", "warn", `en erreur : ${r.last_scrape.error ?? "?"}`);

  const total = r.classes_by_department.reduce((s, d) => s + d.this_week + d.next_week, 0);
  // En période de cours, zéro séance veut dire que le scraping est cassé : erreur.
  // En vacances (ou calendrier inconnu), zéro séance est possible : simple avertissement.
  add("cours à venir", total > 0 ? "ok" : opts.schoolPeriod ? "error" : "warn",
    `${total} séances cette semaine et la suivante${opts.schoolPeriodReason ? ` · ${opts.schoolPeriodReason}` : ""}`);
  for (const d of r.classes_by_department) {
    if (total > 0 && d.this_week + d.next_week === 0) add(`cours ${d.name}`, "warn", "aucune séance cette semaine ni la suivante");
  }

  if (r.room_mapping.ratio !== null) {
    add("salles reconnues", r.room_mapping.ratio >= THRESHOLDS.minMappingRatio ? "ok" : "warn",
      `${Math.round(r.room_mapping.ratio * 100)} % des séances avec salle sont reliées à une salle connue`);
  }
  if (r.unknown_rooms_last_7_days.length) {
    add("salles inconnues", "warn", r.unknown_rooms_last_7_days.slice(0, 15).join(", "));
  }
  return checks;
}

async function httpCheck(name: string, url: string, headers: Record<string, string>): Promise<Check> {
  const t = Date.now();
  try {
    const res = await fetch(url, { headers });
    const ms = Date.now() - t;
    return { name, level: res.ok ? (ms > 3000 ? "warn" : "ok") : "error", detail: `HTTP ${res.status} en ${ms} ms` };
  } catch (e) {
    return { name, level: "error", detail: (e as Error).message };
  }
}

async function main() {
  const { url, anonKey } = env();
  const checks: Check[] = [];

  checks.push(await httpCheck("auth", `${url}/auth/v1/health`, { apikey: anonKey }));
  checks.push(await httpCheck("rest", `${url}/rest/v1/buildings?select=id&limit=1`, { apikey: anonKey }));

  // RLS : un visiteur non connecté ne doit rien lire
  const { data: anonRooms, error: anonErr } = await anonClient().from("rooms").select("id").limit(1);
  checks.push({
    name: "RLS visiteur",
    level: anonErr ? "error" : anonRooms?.length ? "error" : "ok",
    detail: anonErr ? anonErr.message : anonRooms?.length ? "un visiteur non connecté lit les salles !" : "aucune donnée exposée sans compte",
  });

  const { data, error } = await serviceClient().rpc("health_report");
  if (error) checks.push({ name: "health_report", level: "error", detail: error.message });
  else {
    const period = await resolveSchoolPeriod(new Date(), process.env.HEALTH_SCHOOL_PERIOD);
    checks.push(...evaluate(data as HealthReport, { schoolPeriod: period.value, schoolPeriodReason: period.reason }));
  }

  const icon: Record<Level, string> = { ok: "OK  ", warn: "WARN", error: "ERR " };
  for (const c of checks) console.log(`${icon[c.level]} ${c.name.padEnd(18)} ${c.detail}`);
  const errors = checks.filter((c) => c.level === "error").length;
  console.log(`\n${errors ? `${errors} erreur(s)` : "Tout est OK"} · ${checks.filter((c) => c.level === "warn").length} avertissement(s)`);
  if (errors) process.exitCode = 1;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("src/health.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
