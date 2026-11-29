// Lance `docker compose` avec les clés de Supabase.
// Usage : node tools/docker.mjs [--hosted] <arguments de docker compose>
//   sans option : Supabase local, clés lues dans `supabase status`
//     npm run docker:up / docker:scrape / docker:down / docker:logs
//   --hosted : Supabase hébergé, clés lues dans .env.prod
//     npm run docker:up:hosted
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const shell = process.platform === "win32";

function localEnv() {
  let out;
  try {
    out = execFileSync("supabase", ["status", "-o", "env"], { encoding: "utf8", shell, stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    console.error("Supabase local ne répond pas : lance d'abord `npm run db:start` (Docker Desktop ouvert).");
    process.exit(1);
  }
  const env = {};
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
    if (m) env[m[1]] = m[2];
  }
  if (!env.API_URL || !env.ANON_KEY || !env.SERVICE_ROLE_KEY) {
    console.error("`supabase status` n'a pas renvoyé API_URL, ANON_KEY et SERVICE_ROLE_KEY.");
    process.exit(1);
  }
  return {
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL ?? env.API_URL,
    VITE_SUPABASE_ANON_KEY: env.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: env.SERVICE_ROLE_KEY,
    // le conteneur du scraper joint le Supabase local par la machine hôte
    SCRAPER_SUPABASE_URL: "http://host.docker.internal:55321",
  };
}

function hostedEnv() {
  if (!existsSync(".env.prod")) {
    console.error("Fichier .env.prod introuvable : copie .env.prod.example et remplis-le.");
    process.exit(1);
  }
  // lu sans toucher à process.env : le mot de passe de la base ne part pas vers docker compose
  const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY } = parseEnv(readFileSync(".env.prod", "utf8"));
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error(".env.prod doit contenir SUPABASE_URL, SUPABASE_ANON_KEY et SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
  }
  return {
    VITE_SUPABASE_URL: SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY,
    SCRAPER_SUPABASE_URL: SUPABASE_URL,
  };
}

let args = process.argv.slice(2);
const hosted = args.includes("--hosted");
args = args.filter((a) => a !== "--hosted");
const keys = hosted ? hostedEnv() : localEnv();

const res = spawnSync("docker", ["compose", ...args], { stdio: "inherit", shell, env: { ...process.env, ...keys } });
if (res.status === 0 && args[0] === "up") {
  const target = hosted ? `Supabase hébergé (${keys.VITE_SUPABASE_URL})` : "Supabase local";
  console.log(`\nDédale tourne sur http://localhost:8080, branché sur le ${target}. Arrêt : npm run docker:down`);
}
process.exit(res.status ?? 1);
