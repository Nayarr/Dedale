# Scraper Formadep -> Supabase local. Lancer avec `npm run docker:scrape`.
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY web/package.json web/
COPY scraper/package.json scraper/
COPY checks/package.json checks/
RUN npm ci --workspace scraper
COPY scraper/ scraper/
# intitulés de séance -> groupes (partagé avec l'appli, pour cibler les notifications)
COPY web/src/lib/edt.ts web/src/lib/edt.ts
WORKDIR /app/scraper
CMD ["npx", "tsx", "src/index.ts"]
