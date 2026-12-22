# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**Meena Inventory** — an internal Inventory & Operations Management System for the Thai restaurant **Meena Platoo (มีนาปลาทู)**. npm workspaces monorepo: `apps/api` (NestJS + MongoDB) and `apps/web` (React + Vite).

The full product/domain/authorization/UI spec lives in `plan.md` at the repo root — **read it before implementing any non-trivial feature**. It defines the business rules (inventory movement rules, requisition vs. transfer semantics, RBAC + Permission + Zone Scope model, Thai-first localization, blue/white branding) that the code below already implements. Do not treat this app as generic CRUD; every mutation is expected to be authorized, validated, and traceable through an inventory movement per `plan.md` §52–53.

## Commands

Run from the repo root (npm workspaces):

```bash
npm run dev:api        # apps/api start:dev (Nest watch mode, port 3000)
npm run dev:web        # apps/web dev (Vite, port 5173)
npm run build:api
npm run build:web
npm run seed           # apps/api seed script — permissions/roles/zones, master categories/units/ingredients, owner user
npm run lint           # lints both api and web
```

Inside `apps/api`:

```bash
npm run start:dev      # watch mode
npm run test           # jest unit tests (*.spec.ts, colocated in src/)
npm run test -- inventory.service   # run a single test file by name pattern
npm run test:integration   # whole app on an in-memory MongoDB replica set (test/integration/*.int-spec.ts)
npm run bench          # times the heaviest reads on 200,000 synthetic movements, in memory
npm run test:cov
npm run lint           # eslint --fix
npm run seed           # ts-node src/database/seed.ts
```

Inside `apps/web`:

```bash
npm run dev
npm run build           # tsc -b && vite build
npm run lint             # oxlint
npm run test             # vitest (*.test.ts next to the code)
npm run check:bundle     # after a build: fails when first-load JS passes 180 kB gzip
```

There is no root-level test runner — run tests from within `apps/api` or `apps/web`. `.github/workflows/ci.yml` runs all of them on pull requests, the API's in both UTC and Bangkok time.

Use Node ≥ 22 (`engines`); `oxlint` and `vite build` fail on Node 20. If `vite build`/`oxlint` report a missing native binding (lockfile created on another OS), run `npm install --no-save @rolldown/binding-<platform> @oxlint/binding-<platform>` with the versions the installed `rolldown`/`oxlint` expect.

End-user documentation (Thai) lives in `docs/USER_GUIDE.md` — update it when a user-facing flow changes, along with the matching help-chat article in `apps/api/src/help/articles/`.

## Engineering rules

Both apps:

- Refactors change no behavior, response or look. A bug fix is its own commit, with a test that failed first.
- Look in `common/` (api) or `components/`, `hooks/`, `utils/` (web) before writing a helper. Extract on the third copy, not the first, and prefer small typed helpers to generic frameworks.
- A change users will notice adds an entry to `apps/web/src/features/announcements/announcements.ts` in the same pull request (kind `changed` when an existing way of working changes), dated the day it goes live; behind-the-scenes work does not. Never change an id that has reached prod.
- A performance change comes with a before/after number from `npm run bench` or `npm run check:bundle`.

## Where things are

- `apps/api/CLAUDE.md`: API rules, authorization pipeline, inventory, and every business module. Read it before changing the API.
- `apps/web/CLAUDE.md`: web rules, data fetching, routing and shared components. Read it before changing the web app.
- `plan.md`: the product, domain and permission spec.

**Environments / databases**: one Atlas cluster, one database per environment, picked by the path in `MONGODB_URI` (no path = MongoDB's default `test`). Dev runs only on local machines against `test`; prod is the API on Render (`meena-platoo-production.onrender.com`) against `meena_prod`, with the web on Vercel (`meena-platoo-web`, only `VITE_API_URL=/api`). `apps/web/vercel.json` proxies `/api/*` to Render so the browser sees one site and the `sameSite: 'lax'` refresh cookie is first-party — keep that rewrite above the SPA fallback and update its destination if the Render URL changes. Render (Root Directory `apps/api`) builds with `npm ci --include=dev && npm run build` and starts with `npm run start:prod`; it must install devDependencies because `NODE_ENV=production` otherwise skips `@nestjs/cli`. Prod secrets live in the Render/Vercel dashboards, never in the repo. `apps/api/scripts/clone-db.mjs --from <db> --to <db> [--dry-run|--replace]` copies a database with its indexes (skips `sessions`); use it for prod → dev refreshes, never dev → prod.

## Cross-cutting

When a change affects business state, trace it through the full chain the domain expects (`plan.md` §52): **Auth → Permission → Zone Scope → Inventory → Movement → Audit → Report.** A new mutating feature typically needs: a DTO with `class-validator` rules, a permission constant + role matrix update, a `ZoneScope` decorator on the controller route, a service method that goes through `InventoryService`/`StockMovementsService` where stock is involved, and corresponding frontend route guarding — not just a UI form.
