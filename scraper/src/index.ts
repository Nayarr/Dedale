/**
 * Scraper Formadep -> Supabase.
 *
 * Variables d'environnement :
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   (absentes avec --dry-run)
 *   SCRAPE_DEPS        départements à récupérer (défaut : site de Vitry = 2,14,31,32)
 *   SCRAPE_WEEKS_AHEAD nombre de semaines publiées à partir de la semaine courante (défaut 3)
 *   SCRAPE_FROM        date de référence 'YYYY-MM-DD' au lieu d'aujourd'hui (tests, rattrapage)
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT  notifications push des changements de cours (facultatif)
 *   SCRAPE_PROMOS      ids de promos à récupérer seulement (bouton « Actualiser » : une promo, une semaine)
 *
 * Usage : npm run scrape [-- --dry-run]
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Formadep } from "./formadep.js";
import { parseWeek, type ClassItem } from "./parse.js";
import { weeksToScrape } from "./weeks.js";
import { sendPendingPushes } from "./push.js";

const DRY_RUN = process.argv.includes("--dry-run");
const DEPS = (process.env.SCRAPE_DEPS || "2,14,31,32").split(",").map(Number);
const WEEKS_AHEAD = Number(process.env.SCRAPE_WEEKS_AHEAD ?? 3);
const REF_DATE = process.env.SCRAPE_FROM || new Date().toISOString().slice(0, 10);
const ONLY_PROMOS = process.env.SCRAPE_PROMOS ? new Set(process.env.SCRAPE_PROMOS.split(",").map(Number)) : null;

const DEPARTMENT_NAMES: Record<number, string> = {
  2: "Chimie",
  14: "Réseaux et Télécommunications",
  31: "GEA",
  32: "Informatique",
};

async function main() {
  let db: SupabaseClient | null = null;
  let runId: number | null = null;
  if (!DRY_RUN) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY requis (ou --dry-run)");
    db = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await db.from("scrape_runs").insert({}).select("id").single();
    if (error) throw error;
    runId = data.id;
  }

  const stats = { departments: 0, promos: 0, weeks: 0, classes: 0, unmapped: new Set<string>(), errors: [] as string[] };
  const dryOut: Record<string, ClassItem[]> = {};

  for (const dep of DEPS) {
    try {
      const { client, promos } = await Formadep.open(dep);
      stats.departments++;
      if (db) {
        await must(db.from("departments").upsert({ id: dep, name: DEPARTMENT_NAMES[dep] ?? `Département ${dep}` }));
        await must(db.from("promos").upsert(promos.map((p) => ({ id: p.id, department_id: dep, name: p.name, updated_at: new Date().toISOString() }))));
      }
      for (const promo of promos) {
        if (ONLY_PROMOS && !ONLY_PROMOS.has(promo.id)) continue;
        try {
          const page = await client.promoPage(promo.id);
          const weeks = weeksToScrape(page.weeks, REF_DATE, WEEKS_AHEAD);
          if (weeks.length) stats.promos++;
          for (const week of weeks) {
            const html = await client.weekPage(promo.id, page.html, week);
            const items = parseWeek(html, week.monday);
            stats.weeks++;
            stats.classes += items.length;
            items.filter((i) => i.room_raw && !i.room_code).forEach((i) => stats.unmapped.add(i.room_raw));
            if (db) {
              const { error } = await db.rpc("ingest_week", { p_promo_id: promo.id, p_week_start: week.monday, p_items: items });
              if (error) throw error;
              await must(db.from("week_syncs").upsert({ promo_id: promo.id, week_start: week.monday, synced_at: new Date().toISOString() }));
            } else {
              dryOut[`${dep}/${promo.id} ${promo.name} S${week.week}`] = items;
            }
            console.error(`dep ${dep} · ${promo.name.padEnd(24)} S${week.week} (${week.monday}) : ${items.length} séances`);
          }
        } catch (e) {
          stats.errors.push(`dep ${dep} promo ${promo.id}: ${(e as Error).message}`);
          console.error(stats.errors.at(-1));
        }
      }
    } catch (e) {
      stats.errors.push(`dep ${dep}: ${(e as Error).message}`);
      console.error(stats.errors.at(-1));
    }
  }

  // notifications des changements de cours détectés pendant la récupération
  let push: Awaited<ReturnType<typeof sendPendingPushes>> | null = null;
  if (db) {
    try {
      push = await sendPendingPushes(db);
    } catch (e) {
      stats.errors.push(`notifications: ${(e as Error).message}`);
      console.error(stats.errors.at(-1));
    }
  }

  const summary = { ...stats, unmapped: [...stats.unmapped].sort(), push };
  console.error(JSON.stringify(summary, null, 1));
  if (DRY_RUN) console.log(JSON.stringify(dryOut, null, 1));

  // une actualisation d'une promo peut tomber sur une semaine sans cours (vacances) : pas une panne
  const failed = (stats.classes === 0 && !ONLY_PROMOS) || stats.errors.length > 0;
  if (db && runId !== null) {
    await must(db.from("scrape_runs").update({
      finished_at: new Date().toISOString(),
      status: failed ? "error" : "ok",
      stats: summary,
      error: stats.errors.join("\n") || (stats.classes === 0 ? "Aucune séance récupérée" : null),
    }).eq("id", runId));
  }
  if (failed) process.exitCode = 1; // fait échouer le job GitHub Actions -> notification
}

async function must<T extends { error: unknown }>(p: PromiseLike<T>): Promise<T> {
  const r = await p;
  if (r.error) throw r.error;
  return r;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
