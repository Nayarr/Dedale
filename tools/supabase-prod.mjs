// Lance le Supabase CLI sur le projet de production avec les valeurs de .env.prod.
// Usage : npm run prod:link | npm run prod:push | npm run prod:seed
// Le CLI lit lui-même SUPABASE_DB_PASSWORD dans l'environnement (pas de mot de passe en argument).
import { execSync } from 'node:child_process'

const cmd = process.argv[2]
const ref = process.env.SUPABASE_PROJECT_REF
if (!process.env.SUPABASE_DB_PASSWORD) throw new Error('SUPABASE_DB_PASSWORD manquant dans .env.prod')

const commands = {
  link: () => {
    if (!ref) throw new Error('SUPABASE_PROJECT_REF manquant dans .env.prod')
    return `supabase link --project-ref ${ref}`
  },
  push: () => 'supabase db push',
  seed: () => 'supabase db push --include-seed',
}
if (!commands[cmd]) throw new Error(`Commande inconnue : ${cmd} (link, push, seed)`)
execSync(commands[cmd](), { stdio: 'inherit' })
