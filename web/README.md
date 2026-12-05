# Interfaccia web (SvelteKit)

SPA statica (`adapter-static`, fallback `index.html`) servita da PocketBase e impacchettata nell'app
Android da Capacitor. TypeScript, Tailwind CSS, traduzioni it/en/es/fr con Paraglide (`messages/*.json`).

```bash
pnpm install
pnpm dev            # http://localhost:5173 (PocketBase locale: ../server/dev.sh)
pnpm test           # test unitari (Vitest)
pnpm check          # controllo dei tipi
pnpm lint           # Prettier + ESLint
pnpm build          # build in build/, da copiare in pb_public sul server
```

Per i test end-to-end: `pnpm test:e2e:install` (una volta), poi `pnpm test:e2e`.
