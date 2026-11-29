// Lance `docker compose` avec les clés du Supabase local, lues dans `supabase status`.
// Usage : node tools/docker.mjs <arguments de docker compose>
//   npm run docker:up / docker:scrape / docker:down / docker:logs
import { execFileSync, spawnSync } from "node:child_process";

const shell = process.platform === "win32";

function supabaseEnv() {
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
  return env;
}

const s = supabaseEnv();
const args = process.argv.slice(2);
const res = spawnSync("docker", ["compose", ...args], {
  stdio: "inherit",
  shell,
  env: {
    ...process.env,
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL ?? s.API_URL,
    VITE_SUPABASE_ANON_KEY: s.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: s.SERVICE_ROLE_KEY,
  },
});
if (res.status === 0 && args[0] === "up") console.log("\nDédale tourne sur http://localhost:8080 (arrêt : npm run docker:down)");
process.exit(res.status ?? 1);
