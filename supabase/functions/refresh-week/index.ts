// Bouton « Actualiser » de l'emploi du temps : relance la récupération Formadep d'une semaine d'une promo.
// Le scraping lui-même reste dans le scraper (GitHub Actions, workflow Scrape lancé à la demande) : même code,
// mêmes règles, et les notifications de changement partent comme après une récupération planifiée.
//
// Secrets de la fonction : GITHUB_TOKEN (jeton fin, droit « Actions : écriture » sur le dépôt),
// GITHUB_REPO (« propriétaire/dépôt »), GITHUB_REF (branche, « main » par défaut),
// GITHUB_API_URL (facultatif : https://api.github.com par défaut ; un faux serveur pour les tests en local).
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "POST attendu" });

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  // utilisateur connecté (le jeton de l'appli)
  const token = req.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
  const { data: auth } = await admin.auth.getUser(token);
  if (!auth.user) return json(401, { error: "Connexion requise" });

  const { promo_id, week_start } = await req.json().catch(() => ({}));
  if (!Number.isInteger(promo_id) || !/^\d{4}-\d{2}-\d{2}$/.test(week_start ?? "") || new Date(`${week_start}T12:00:00Z`).getUTCDay() !== 1) {
    return json(400, { error: "promo_id (entier) et week_start (lundi AAAA-MM-JJ) attendus" });
  }
  const { data: promo } = await admin.from("promos").select("id, department_id").eq("id", promo_id).maybeSingle();
  if (!promo) return json(404, { error: "Promo inconnue" });

  const repo = Deno.env.get("GITHUB_REPO");
  const gh = Deno.env.get("GITHUB_TOKEN");
  if (!repo || !gh) return json(503, { error: "Actualisation pas encore configurée sur le serveur" });

  const { data: ok, error } = await admin.rpc("claim_refresh", { p_promo_id: promo_id, p_week_start: week_start, p_user: auth.user.id });
  if (error) return json(500, { error: error.message });
  if (!ok) {
    // déjà demandée il y a moins de 5 min : l'appli attend celle-là (ou voit qu'elle est déjà arrivée)
    const { data: last } = await admin.from("refresh_requests").select("requested_at").eq("promo_id", promo_id).eq("week_start", week_start).maybeSingle();
    return json(200, { status: "recent", requested_at: last?.requested_at ?? null });
  }

  const api = Deno.env.get("GITHUB_API_URL") ?? "https://api.github.com";
  const res = await fetch(`${api}/repos/${repo}/actions/workflows/scrape.yml/dispatches`, {
    method: "POST",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${gh}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "dedale-refresh",
    },
    body: JSON.stringify({
      ref: Deno.env.get("GITHUB_REF") ?? "main",
      inputs: { weeks_ahead: "1", deps: String(promo.department_id), promos: String(promo_id), from: week_start },
    }),
  });
  if (!res.ok) {
    // on libère le créneau pour qu'un nouvel appui puisse réessayer
    await admin.from("refresh_requests").delete().eq("promo_id", promo_id).eq("week_start", week_start);
    return json(502, { error: `GitHub ${res.status}` });
  }
  return json(202, { status: "started" });
});
