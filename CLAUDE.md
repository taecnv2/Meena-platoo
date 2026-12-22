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
- A performance change comes with a before/after number from `npm run bench` or `npm run check:bundle`.

API:

- A document's status and the stock it moves change in the same transaction. Read the document again inside the callback with the session (MongoDB may run it twice), save it with `saveOrConflict`, and audit/notify after commit. Waste, requisitions and purchase orders have `optimisticConcurrency`: a query update that decides something on them must `$inc: { __v: 1 }`.
- Never use the server's local time (`getFullYear`, `getMonth`...; ESLint refuses it). Use `common/utils/business-date.util.ts` and `buildDateRangeQuery`, and give every `$dateToString` `timezone: BUSINESS_TIME_ZONE`.
- No query per item: load lists with `findManyWithUnit` / `resolveQuantities`. Writes in one session stay sequential.
- A read must not scan all of `stockMovements`: bound it by date or ingredient and check the documents read with `npm run bench`. A single-field index that starts a longer one is redundant.
- What is polled returns only what the poller shows (`GET /dashboard/pending` for the menu badges).

Web:

- Pages are listed in `src/app/pages.ts` with `lazyPage` and routed as `<Pages.X />`; never import a page statically. Import a heavy library only from the page that needs it.

## Architecture

### Backend (`apps/api`, NestJS + Mongoose/MongoDB)

One module per business domain under `src/`, mirroring `plan.md` §4 (auth, users, roles, permissions, zones, categories, units, suppliers, ingredients, inventory, stock-movements, transfers, requisitions, stock-counts, purchasing, waste, production, recipes, sales, barcodes, line, imports, reports, dashboard). Each module follows `*.module.ts` / `*.controller.ts` / `*.service.ts` / `dto/` / `schemas/`.

**Request authorization pipeline** (mirrors `plan.md` §6/§16, wired globally in `app.module.ts` via `APP_GUARD`, executed in this order for every request):

1. `JwtAuthGuard` — authenticates via `Authorization: Bearer` header (passport-jwt strategy in `auth/strategies/jwt.strategy.ts`); routes opt out with the `@Public()` decorator.
2. `PermissionGuard` — reads `@RequirePermission('resource.action')` metadata and checks it against `request.user.permissions`.
3. `ZoneScopeGuard` — reads `@ZoneScope({ source, field, ... })` metadata and checks the resolved zone id against `request.user.zoneIds` (bypassed if `user.isSuperScope`, i.e. Owner-style all-zone access).

`ZoneScope` can resolve the target zone id from the request `param`/`query`/`body`, or from an existing `entity` (looked up via `ModuleRef` calling `findZoneIdById(id, field)` on a service that implements `ZoneLookupService` — e.g. resolving a requisition's own `toZoneId` when approving it, not something present on the request body). When adding a new mutating endpoint that touches zone-scoped data, add both decorators — don't rely on service-layer checks alone.

Permission codes follow `resource.action` (e.g. `requisition.approve`) and must never be zone-specific (no `kitchen.inventory.read`) — zone restriction is always the separate `ZoneScope` layer. See `common/constants/permissions.ts` and `common/constants/roles.ts` for the canonical list and the default role→permission matrix (`plan.md` §9–19), applied by `database/seed.ts`.

**Inventory consistency rules** (`plan.md` §21–23, implemented in `inventory/inventory.service.ts`):

- `ZoneStock` documents (`ingredientId` + `zoneId`) are the source of truth for "how much of X is in zone Y"; total restaurant stock is always the sum across zones.
- Every stock mutation goes through `InventoryService.increment` / `.decrement`, which atomically updates `ZoneStock` and appends an immutable `StockMovement` record in the same MongoDB transaction (`withTransaction`, via `connection.startSession()`). Movements are never edited after creation.
- `decrement` uses a conditional `$gte` filter so concurrent operations can't drive stock negative (`plan.md` §40); a failed decrement throws `ConflictException` without writing a movement.
- **Requisition creation does not move stock** — only approval → fulfillment → the resulting Transfer does (`plan.md` §24, §22 Rule 2/3). Don't conflate the two flows.
- `GET /stock-movements` adds `document` (the PO, requisition, count, waste, production or sales day behind each row) through `MovementReferencesService`; a new `ReferenceType` with its own document needs a lookup there and an entry in the web's `MovementSource.tsx`. A transfer's baht value comes from its `TRANSFER_OUT` movements, not today's price.
- When adding a new stock-affecting feature (purchasing receive, waste, stock count adjustment, etc.), route it through `InventoryService.increment`/`decrement` inside `withTransaction` rather than writing to `ZoneStock` directly.
- `IN_MOVEMENT_TYPES` / `OUT_MOVEMENT_TYPES` in `stock-movements/schemas/stock-movement.schema.ts` are the single source for "adds vs removes stock" — reports and the ledger use them, so a new movement type must be added to one of them.

**Units & conversion** (`ingredients/unit-conversion.util.ts`, `IngredientsService.resolveQuantity`):

- `ZoneStock.quantity` and `StockMovement.quantity` are always in the ingredient's **base unit**. DTOs that take a quantity also accept an optional `unitId`; the service calls `ingredientsService.resolveQuantity(ingredientId, quantity, unitId)` first and works with `baseQuantity`. Do the same in any new quantity-taking endpoint.
- A unit converts if it is the base unit, one of `Ingredient.unitConversions` (`1 unitId = factor × base`, e.g. 1 ลัง = 12 ขวด), or the same WEIGHT/VOLUME type (ratio of `Unit.conversionFactor`, e.g. G = 0.001 of KG). Anything else is a Thai `BadRequestException`.
- Movements keep what was keyed in (`inputQuantity`/`inputUnit`); a per-entered-unit cost is divided by the factor before it becomes `unitCost` (cost per base unit). PO lines are the exception: they keep `unit`/`unitCost` in the ordered unit plus a frozen `conversionFactor`, converted on receive.

**Cost, minimums and the overview**: `Ingredient.defaultCost` is a moving weighted average, recalculated on receipt by `InventoryService.receive()` (`average-cost.util.ts`) — use `receive()` rather than `increment()` for anything bought at a price. `minimumStock` is always compared with the whole-restaurant total (`common/utils/stock-status.util.ts`; at or below = low). `GET /inventory/overview` is the per-ingredient view (days left, idle, suggested minimum) and limits quantities to the caller's zones. Never sum quantities of different ingredients in a report: units differ, so report item counts or baht.

**Lots & expiry** (`inventory/stock-lots.service.ts`, `lot-allocation.util.ts`): `stockLots` subdivides a `ZoneStock` row by expiry date for ingredients with `trackExpiry`; `ZoneStock` stays the source of truth and whatever lots don't cover is undated stock. Lots are only written from `InventoryService.increment`/`decrement` (after the ZoneStock write, which serializes concurrent movements) plus the `/inventory/lots` date edits. Usage takes undated stock, then the soonest expiry, and refuses expired goods (`ExpiredStockException`); waste takes the reported lot (`Waste.stockLotId`), then expired first. A transfer must pass the outgoing movement's `lots` into the incoming one. Anything that offers or approves stock to hand over uses `getUsableQuantities` (expired excluded). Expiry dates are `'YYYY-MM-DD'` strings in Bangkok time (`common/utils/business-date.util.ts`) -- never `Date`. `planPick.ts` in the web mirrors the USE order; keep them in sync.

**Procurement** (`procurement/`, separate from `purchasing/` so its routes don't clash with `purchasing/:id`): `/procurement/reorder` (`reorder.util.ts`: usage x (days + lead time), capped by shelf life, less usable stock and open POs, at least the minimum), `/procurement/orders` (one submitted PO per supplier), `/procurement/prices`, `/procurement/settings` (thresholds in `stock-settings/`, per-ingredient rules on `Ingredient`). Forecasts use `averageDailyConsumption` (no waste), not `averageDailyUsage`. `PriceAlertsService` compares each receipt with the same supplier's last three prices after commit. `DailyDigestService` sends the morning notices from 07:00 with an in-process timer; the unique key in `dailyJobs` makes it once a day across processes.

**Notifications**: `NotificationsService.notifyByPermission({ permissions, zoneId, exceptUserId })` tells whoever can act on something; `STOCK_LOW` fires after commit, once per crossing of the minimum. `NotificationBell` maps `entity`/`type` to a page, so a new type needs a target there.

**Blind stock counts**: `GET /stock-counts/sheet` returns ingredient ids only, and `expectedQuantity`/`difference` come back as `null` without `stockCount.approve`. Approval applies the difference, not the absolute count.

**Receiving zones**: stock-in and PO receive may target the WAREHOUSE or any zone with `Zone.allowReceiving` (`ZonesService.assertCanReceive`); requisitions may be drawn from the same set (`ZonesService.isStockSource`). `@ZoneScope({ ..., optional: true })` lets a request omit the zone (service falls back to a server-chosen one) while still checking a zone that is supplied.

**Cross-domain pages** (`insights/`): read-only aggregates behind one screen each: `/insights/home` (today's tasks and low stock per own zone, no permission, each part checked against the caller's rights), `/insights/money` (dashboard), `/insights/ingredients/:id`, `/insights/suppliers/:id`. A part the caller may not see comes back as `null`/empty rather than failing the page. `balance-trail.util.ts` rebuilds the balance after each movement backwards from the current ZoneStock.

**PO due dates**: `PurchaseOrder.expectedOn` is a `'YYYY-MM-DD'` string, moved only through `PATCH /purchasing/:id/expected-date` (counts `rescheduleCount`). Lateness and received % live in `purchasing/order-progress.util.ts`; `pages/purchasing/components/orderFigures.ts` in the web mirrors the received %. On-time delivery is judged only for orders with a due date.

**Waste photos** (`waste/`): one per report, shrunk in the browser (`utils/photo.ts`), checked by content (`waste-photo.util.ts`), kept in their own collection with a 180-day TTL and served only by `GET /waste/:id/photo` (zone-scoped). Lists carry `hasPhoto`, never the picture.

**Production** (`production/`): one batch decrements a raw ingredient (`PRODUCTION_OUT`) and increments portion outputs (`PRODUCTION_IN`) in one transaction; the raw cost is split by `production-cost.util.ts` (by portion weight when every output has one, else per unit).

**Recipes & sales** (`recipes/`, `sales/`): a recipe is one dish's ingredients in base units plus a price; cost is always computed (`recipe-cost.util.ts`), never stored on the recipe. `POST /sales/preview` and `POST /sales` share one plan (`sales-plan.util.ts`): each sold name resolves by explicit choice, then the remembered `salesItems` mapping, then recipe name, then ingredient name; an unresolved name blocks saving. Recipes deduct from `recipe.zoneId` or the KITCHEN zone, items sold as is from FRONT_OF_HOUSE. Deductions are `AUTO_DEDUCTION`, cancelling returns them with `AUTO_DEDUCTION_CANCEL`. One ACTIVE day per date; there is no edit, only cancel and re-enter. Sales never fail for lack of stock: they take what is usable, record the shortage and notify `SALES_SHORTAGE`. Sales lines snapshot usage and cost, so later recipe changes don't rewrite history. **Counts win over late sales** (`common/utils/count-coverage.util.ts`): a count from 17:00 covers that day's sales, an earlier one only the day before; what an approved count already covers is not deducted, a pending one blocks saving, and cancelling doesn't return stock counted since. These endpoints are restaurant-wide (no `ZoneScope`).

**Menu profit & usage variance** (`reports/`): `/reports/menu-profit` shows per-dish cost at today's prices and totals from the snapshots. `/reports/usage-variance` (`usage-variance.util.ts`) compares recipe usage with opening + received - waste - other out - counted, per ingredient and zone, between approved counts; anything not counted in the range is listed, not guessed.

**Barcodes** (`barcodes/`): one code maps to one ingredient *and unit* (a case code counts 24 bottles). `normalizeBarcode` is mirrored in `apps/web/src/features/scan/barcode.ts`; keep them in sync. The scan page saves through the ordinary bulk receive/issue and stock count endpoints.

**LINE summary** (`line/`): Messaging API push at 07:00, 09:00 (yesterday) or 22:30 (today) from an in-process timer, once a day through `daily-jobs/`. Recipients connect by typing a 24-hour code in the chat, received on the public, signature-checked `POST /line/webhook` (needs the raw body, enabled in `main.ts`). The PURCHASING audience never gets SALES or OVERUSE. Without `LINE_CHANNEL_ACCESS_TOKEN`/`LINE_CHANNEL_SECRET` the feature stays off.

**Imports** (`imports/`): `POST /imports/ingredients { rows, dryRun }` — the same plan runs for preview and commit; rows are independent (an error skips only that row); missing categories/units are created only if the user has their create permission; opening balances use `InventoryService.setBalance` (`referenceType: 'IMPORT'`) and are zone-scoped per row in the service because one request can name many zones. The web column contract is `apps/web/src/features/import/ingredientImportColumns.ts`, documented for users in `docs/USER_GUIDE.md` — keep the two in sync.

**Help chat** (`help/`): `GET /help/topics`, `POST /help/ask { question | articleId, history? }`, open to any signed-in user (no permission: it reads guide content only, never business data). Answers come from the curated articles in `help/articles/*.articles.ts` (keyword + bigram match, `help-search.util.ts`) and flag tasks the user's role can't do; when `ANTHROPIC_API_KEY` is set, `HelpAiService` has Claude (`HELP_AI_MODEL`, default `claude-opus-5-5`, structured output, cached guide prompt, 20 calls/user/10 min) write the answer from the same articles, falling back to the article answer on any failure. The articles mirror `docs/USER_GUIDE.md`: when a user-facing flow changes, update its article too (`help.service.spec.ts` checks ids, `related` links, permission codes and sample questions). Web widget: `apps/web/src/features/help/HelpChat.tsx`, mounted in `AppLayout`.

**Cost breakdown** (`reports/cost-breakdown.*`): groups outgoing cost into USED / STAFF_MEAL / WASTE / SHORTAGE and compares with the preceding period; its total equals `/reports/cost`.

**Operational reports** (`reports/operational-reports.service.ts`): `/reports/ledger` (daily opening/in/out/closing rebuilt backwards from current ZoneStock, `ledger.util.ts`; transfers excluded when no zone filter), `/reports/supplier-statement` (STOCK_IN movements carrying `supplierId`), `/reports/consignment` (ingredients with `consignmentOwner`; sales = STOCK_OUT with reason `SALE` plus recorded sales deductions).

**Seed master data** (`database/seed-data/`): `master-data.ts` holds the category/unit seeds, `master-ingredients.ts` the restaurant's 205-item ingredient list (stable codes like `ALC-001`, first tag = where it is kept). Seeding only inserts rows whose code *and* name are both new (units/categories likewise match an existing record by name), never updates existing records; `SEED_REPLACE_INGREDIENTS=true` sets ingredients missing from the list to INACTIVE (never deletes). `master-ingredients.spec.ts` guards uniqueness and references -- add new items with new codes rather than renumbering.

**Seeding roles and zones** (`database/role-seed.util.ts`): safe on production. A default role keeps the restaurant's edits and only receives permission codes the `permissions` collection has never seen (OWNER always gets all); existing zones are left alone. `SEED_RESET_ROLES=true` puts the defaults back. So a new permission reaches the default roles only on the first seed after it is added to the registry.

**Log retention**: `notifications` and `auditLogs` carry a TTL index on `createdAt` (`LOG_RETENTION_DAYS` = 180 in `common/constants/retention.ts`); `sessions` expire on their own `expiresAt`. Business records (movements, requisitions, transfers, POs, waste, stock counts, production) are never expired — reports are rebuilt from them. Suppliers can be hard-deleted (`suppliers.delete`) only when no PO or stock movement references them; otherwise deactivate.

**Response/error conventions**: `TransformInterceptor` wraps all successful responses as `{ success: true, data }`; `HttpExceptionFilter` normalizes error responses. User-facing exception messages (validation, `ForbiddenException`, etc.) are written in Thai (see `common/guards/*.guard.ts`) — keep this convention for new endpoints per `plan.md` §63.

**Environments / databases**: one Atlas cluster, one database per environment, picked by the path in `MONGODB_URI` (no path = MongoDB's default `test`). Dev runs only on local machines against `test`; prod is the API on Render (`meena-platoo-production.onrender.com`) against `meena_prod`, with the web on Vercel (`meena-platoo-web`, only `VITE_API_URL=/api`). `apps/web/vercel.json` proxies `/api/*` to Render so the browser sees one site and the `sameSite: 'lax'` refresh cookie is first-party — keep that rewrite above the SPA fallback and update its destination if the Render URL changes. Render (Root Directory `apps/api`) builds with `npm ci --include=dev && npm run build` and starts with `npm run start:prod`; it must install devDependencies because `NODE_ENV=production` otherwise skips `@nestjs/cli`. Prod secrets live in the Render/Vercel dashboards, never in the repo. `apps/api/scripts/clone-db.mjs --from <db> --to <db> [--dry-run|--replace]` copies a database with its indexes (skips `sessions`); use it for prod → dev refreshes, never dev → prod.

**Config**: environment variables are typed/validated through `config/configuration.ts` + `config/env.validation.ts` (`ConfigModule.forRoot({ validate })`), not read ad hoc via `process.env` elsewhere. `.env.example` documents required vars (Mongo URI, JWT access/refresh secrets and TTLs, refresh cookie name, bcrypt rounds, CORS origin, seed owner credentials).

### Frontend (`apps/web`, React 19 + Vite + TanStack Query + Tailwind v4)

- Path alias `@/*` → `src/*` (`vite.config.ts`).
- `src/api/axiosClient.ts` is the single Axios instance: unwraps the backend's `{ success, data }` envelope, attaches the access token from `tokenStore`, and on `401` transparently calls `/auth/refresh` (dedup'd via a shared in-flight `refreshPromise`) before retrying the original request once; refresh failure clears the token and redirects to `/login`.
- `src/api/createCrudApi.ts` is a generic factory (`list/get/create/update`) — use it for straightforward resource endpoints under `src/api/endpoints/*` instead of hand-rolling Axios calls; add resource-specific methods (e.g. approve/fulfill actions) alongside the generated CRUD object.
- Routing (`src/app/router.tsx`) gates every route with `<ProtectedRoute permission={PERMISSIONS.X} />`; add new pages by wrapping their `<Route>` in a `ProtectedRoute` with the matching backend permission constant from `src/constants/permissions.ts`, mirroring the guard chain on the API side. Frontend permission checks are UX only — the real boundary is the backend guard chain above (`plan.md` §37–38).
- `src/features/auth/AuthContext.tsx` holds the authenticated user (with resolved `permissions`/`zoneIds`); `src/hooks/usePermission.ts` and `useZoneAccess.ts` read from it for conditional rendering.
- Shared design-system primitives live in `src/components/` (Button, Input, Select, DataTable, Modal, StatCard, Badge, ConfirmDialog, `UnitSelect`, `SearchableSelect`, `ExportButton`, `ExcelExportButton`, etc.) — reuse these rather than one-off styled elements, per `plan.md` §79.
- Ingredient pickers use `<SearchableSelect>` (a drop-in for `Select` with type-to-search; a hidden native select keeps `register`/`setValue`/`reset` working) because the master list has hundreds of items.
- Quantity inputs pair with `<UnitSelect>` (options from `utils/units.ts#getUnitOptions`, which mirrors the API's conversion rules); show stock as pack breakdowns with `formatPackBreakdown`. Server-side CSV/PDF exports use `ExportButton` + the API's `export/` module; client-side .xlsx (`ExcelExportButton`, `utils/excel.ts` with `write-excel-file` / `read-excel-file`, dynamically imported) is for screens without an export endpoint and for the ingredient sheet that round-trips through the importer.
- UI copy is Thai-first (`src/constants/labels.ts`, `src/constants/nav.ts`); identifiers, types, and API contracts stay in English per `plan.md` §64.
- Look: frosted-glass surfaces on a soft blue gradient body. Use the `glass` / `glass-strong` / `text-gradient` / `num` utilities from `index.css` (Card, DataTable, Modal already do) rather than new `bg-white border` boxes.
- `/home` (`HomePage`) needs no permission and is where users without `dashboard.read` land (`getDefaultRouteForUser`). Everyday jobs live once in `QUICK_ACTIONS` (`constants/nav.ts`) and feed the dashboard, the home page and the ⌘K `CommandPalette`; the palette lists pages from `getVisibleNavItems`, so it never offers a page the role can't open. `openHelpChat()` opens the help chat from anywhere.
- Ingredient and supplier names link to their detail pages with `<IngredientLink>` / `<SupplierLink>` (`components/DetailLink.tsx`, plain text without the permission). `useEditParam` opens an edit dialog from `?edit=<id>`.
- The audit page turns stored before/after values into Thai in `pages/management/auditChanges.ts`; only fields listed there are shown, so a newly logged field needs a label.
- The dashboard reads `/dashboard/owner` (cards, pending counts by type) and `/dashboard/insights?days=` (trend, stock by zone, low-stock watchlist, recent movements; pure helpers in `dashboard-insights.util.ts`), both refetched every 60 s.

### Cross-cutting

When a change affects business state, trace it through the full chain the domain expects (`plan.md` §52): **Auth → Permission → Zone Scope → Inventory → Movement → Audit → Report.** A new mutating feature typically needs: a DTO with `class-validator` rules, a permission constant + role matrix update, a `ZoneScope` decorator on the controller route, a service method that goes through `InventoryService`/`StockMovementsService` where stock is involved, and corresponding frontend route guarding — not just a UI form.
