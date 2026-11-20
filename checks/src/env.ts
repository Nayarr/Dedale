/**
 * Connexion à Supabase pour les tests E2E et le health check.
 * Variables : SUPABASE_URL, SUPABASE_ANON_KEY (clé publique), SUPABASE_SERVICE_ROLE_KEY.
 * En local, sans variables, on lit `supabase status -o env`.
 */
import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface Env {
  url: string;
  anonKey: string;
  serviceKey: string;
}

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  let url = process.env.SUPABASE_URL;
  let anonKey = process.env.SUPABASE_ANON_KEY;
  let serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) {
    const out = execSync("supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const vars = Object.fromEntries(
      out.split(/\r?\n/).filter((l) => l.includes("=")).map((l) => {
        const i = l.indexOf("=");
        return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
      }),
    );
    url ??= vars.API_URL;
    anonKey ??= vars.ANON_KEY ?? vars.PUBLISHABLE_KEY;
    serviceKey ??= vars.SERVICE_ROLE_KEY ?? vars.SECRET_KEY;
  }
  if (!url || !anonKey || !serviceKey) throw new Error("SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY manquants");
  cached = { url, anonKey, serviceKey };
  return cached;
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

export const anonClient = (): SupabaseClient => createClient(env().url, env().anonKey, noSession);
export const serviceClient = (): SupabaseClient => createClient(env().url, env().serviceKey, noSession);
