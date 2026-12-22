# apps/web

React 19 + Vite + TanStack Query + Tailwind v4. The root `CLAUDE.md` holds the commands and the rules for both apps; `plan.md` is the product spec.

## Rules

- Pages are listed in `src/app/pages.ts` with `lazyPage` and routed as `<Pages.X />`; never import a page statically. Import a heavy library only from the page that needs it.
- Ingredients, units, zones, suppliers and categories come from `hooks/useMasterData.ts` (`rows`, `byId`, `names`, `nameOf`; units also `byCode`, `nameByCode`), never from an inline `useQuery`. They are kept five minutes; a page that edits the list passes `{ fresh: true }`.
- Save through `useSaveAction` (one request per double click, toast, refresh). Where a page saves by hand, refresh with `invalidateAfter(queryClient, 'stockChanged', ...)`; add a key to `api/invalidation.ts` rather than listing keys in the page.
- Anything that moves stock or creates a document must survive a double click: `useSaveAction` does, a hand-written save is wrapped in `useOnce()`.
- Building blocks: `DataTable` (50 rows at a time, one layout, prints whole), `CompactTable`, `StatusBadge`, `RowAction`/`EditAction`, `ReportHeader`, `useCrudEditor` + `FormModal` for add/edit dialogs. Write a raw `<table>` only for editable grids or printed documents.
- `pages/<area>` never imports from another area's folder (lint refuses `@/pages/*` outside `src/app`): shared code goes to `components/`, `features/`, `hooks/` or `utils/`.
- Calculation goes in its own tested file next to the page (`receiveLines.ts`, `planPick.ts`); split a page past about 300 lines by responsibility.
- No blur (`glass`) on cards repeated down a list: use `glass-row`.
- Hooks go above every early return.

## Architecture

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
- Pinned menu pages (`src/features/pinned-nav/`): kept on the account (`user.pinnedNavPaths`, `PUT /auth/me/pinned-nav`), edited in `PinEditor`, rules in the tested `pinnedNav.ts`. The first two fill the phone tab bar, so a nav item with a long name needs a `shortLabel`.
- Ingredient and supplier names link to their detail pages with `<IngredientLink>` / `<SupplierLink>` (`components/DetailLink.tsx`, plain text without the permission). `useEditParam` opens an edit dialog from `?edit=<id>`.
- Bills (`pages/bills/`): suggested due date and amount, typed amounts and due badges are in the tested `billForm.ts`; a typed value wins over the suggestion.
- Zone minimums: status and totals come from `utils/zoneMinimum.ts`; the balance page keeps its zone in the address (`?zone=`), where the notice about a zone lands. Weekday names and busy days are in `utils/weekdayUsage.ts`, Monday first like the API.
- Release announcements live in `src/features/announcements/`: the text in `announcements.ts`, who sees what in `pickAnnouncements.ts`. The API only keeps what each user has read. `AnnouncementArea` (bar, dialog, new-version notice) is mounted in `AppLayout` through `loadOptional`, so it stays out of the first download and a tab left open over a release keeps working when its file is gone. What to show is decided once per load and kept in the query cache, so nothing pops up mid-work. `/whats-new` lists them all.
- The audit page turns stored before/after values into Thai in `pages/management/auditChanges.ts`; only fields listed there are shown, so a newly logged field needs a label.
- The dashboard reads `/dashboard/owner` (cards, pending counts by type) and `/dashboard/insights?days=` (trend, stock by zone, low-stock watchlist, recent movements; pure helpers in `dashboard-insights.util.ts`), both refetched every 60 s.
