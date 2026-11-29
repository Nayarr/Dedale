# Appli Dédale comme en production : build Vite figé, servi en statique par Caddy.
# Lancer avec `npm run docker:up` (les variables viennent de `supabase status`).

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY web/package.json web/
COPY scraper/package.json scraper/
COPY checks/package.json checks/
RUN npm ci --workspace web

COPY web/ web/
# Comme chez un hébergeur : les variables VITE_ sont figées dans le JS au moment du build.
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
RUN test -n "$VITE_SUPABASE_URL" && test -n "$VITE_SUPABASE_ANON_KEY" \
  || (echo "VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY requis : lancer npm run docker:up" && exit 1)
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
    VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY
RUN npm run build --workspace web

FROM caddy:2.10-alpine
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/web/dist /srv
EXPOSE 80
