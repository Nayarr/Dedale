// Lance le Supabase CLI sur le projet de production avec les valeurs de .env.prod.
// Usage : npm run prod:link | npm run prod:push | npm run prod:seed
//
// Deux modes :
// - SUPABASE_DB_POOLER_HOST rempli (recommandé) : push et seed passent par l'URL de la base
//   (--db-url), sans `supabase login` ni `link`. Le CLI peut rester connecté à un autre compte.
// - sinon : `supabase link` puis push sur le projet lié (le CLI doit être connecté au compte du projet ;
//   il lit lui-même SUPABASE_DB_PASSWORD dans l'environnement).
import { spawnSync } from 'node:child_process'

const cmd = process.argv[2]
const ref = process.env.SUPABASE_PROJECT_REF
const password = process.env.SUPABASE_DB_PASSWORD
const pooler = process.env.SUPABASE_DB_POOLER_HOST
if (!password) throw new Error('SUPABASE_DB_PASSWORD manquant dans .env.prod')
if (!ref) throw new Error('SUPABASE_PROJECT_REF manquant dans .env.prod')

const dbUrl = pooler && `postgresql://postgres.${ref}:${encodeURIComponent(password)}@${pooler}:5432/postgres`
const target = dbUrl ? ['--db-url', dbUrl] : []
const commands = {
  link: () => (dbUrl ? null : ['link', '--project-ref', ref]),
  push: () => ['db', 'push', ...target],
  seed: () => ['db', 'push', '--include-seed', ...target],
}
if (!commands[cmd]) throw new Error(`Commande inconnue : ${cmd} (link, push, seed)`)
const args = commands[cmd]()
if (!args) {
  console.log('SUPABASE_DB_POOLER_HOST est rempli : pas besoin de link, lance directement prod:push ou prod:seed.')
  process.exit(0)
}

const r = spawnSync('supabase', args, { stdio: ['inherit', 'pipe', 'pipe'], shell: process.platform === 'win32', encoding: 'utf8' })
// le mot de passe ne doit jamais apparaître dans le terminal
const hide = (s) => (s ?? '').split(encodeURIComponent(password)).join('***').split(password).join('***')
process.stdout.write(hide(r.stdout))
process.stderr.write(hide(r.stderr))
process.exit(r.status ?? 1)
