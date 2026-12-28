# Intraweb

Firemní intraweb. Vývoj na Windows, produkce na RHEL v rootless Podmanu.

## Fáze 0

Aktuální stav: scaffold Next.js, tokeny, kvalita a kontejnery.

```
npm install
copy .env.example .env
npm run dev
```

Ověření:

```
npx tsc --noEmit
npm run lint
npm run build
```

Další práce pokračuje Fází 1 podle `docs/06-build-plan.md`.
