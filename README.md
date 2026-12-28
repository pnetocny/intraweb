# Intraweb

Firemní intraweb. Vývoj na Windows, produkce na RHEL v rootless Podmanu.

## Fáze 1

Aktuální stav: databáze, seed, AUTH_MODE=DEV a oprávnění.

```
npm install
copy .env.example .env
```

Doplňte `AUTH_SECRET`. Pokud jsou porty 5432 / 6379 / 3000 obsazené, nastavte v `.env` například `POSTGRES_PORT=55432`, `REDIS_PORT=6381`, `APP_PUBLISH_PORT=3001` a upravte `DATABASE_URL`, `REDIS_URL` i `APP_URL`.

Lokální databáze a Redis:

```
docker compose --env-file .env -f compose.yaml up -d db redis
npx prisma migrate deploy
npx prisma db seed
npm run dev
```

Ověření:

```
npx tsc --noEmit
npm run lint
npm run build
npx prisma validate
npm test
```

Další práce pokračuje Fází 2 podle `docs/06-build-plan.md`.
