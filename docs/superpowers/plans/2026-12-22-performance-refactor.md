# แผน Performance + Refactor + Rules (Full stack)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ทำให้ระบบเร็วขึ้นและยังเร็วเมื่อข้อมูลโต พร้อมลดโค้ดซ้ำทั้ง FE/BE และมี rules ที่กันไม่ให้ปัญหาเดิมกลับมา

**Architecture:** ไม่รื้อระบบ ไม่เปลี่ยน stack หน้าตาและ API contract เดิมคงไว้ ทำทีละ PR เล็กที่ merge และ rollback แยกกันได้ โดยสร้างตาข่ายนิรภัยก่อน แล้วแก้ความถูกต้องของข้อมูล, performance, refactor ตามลำดับ

**Tech Stack:** NestJS 11, Mongoose 9, React 19, Vite 8, TanStack Query 5, Tailwind 4 (เพิ่มเฉพาะ dev dependency: `vitest`, `mongodb-memory-server`)

**Spec:** เอกสารนี้รวม design และแผนไว้ด้วยกัน วิเคราะห์จาก `origin/main` ที่ `d571f9a` (22 ธ.ค. 2026)

---

## 1. สิ่งที่วัดและพบ

ฐานโค้ดอยู่ในสภาพดี: test 309 ข้อผ่านหมด, type check และ ESLint ฝั่ง API ผ่าน, ไม่มี `any`, โค้ดซ้ำแบบก๊อปวางราว 1.1-1.4% จึง **ไม่ควรเขียนใหม่** ควรแก้เฉพาะจุดด้านล่าง

### 1.1 ความถูกต้องของข้อมูล (ต้องแก้ก่อน refactor)

| # | พบ | ผลกระทบ | หลักฐาน |
|---|---|---|---|
| A1 | อนุมัติของเสีย, จ่ายใบเบิก, รับของตาม PO ย้ายสต๊อกใน transaction แต่บันทึกสถานะเอกสาร **หลัง** transaction และไม่ได้ล็อกสถานะ | กดซ้ำหรือสองคนกดพร้อมกันอาจตัด/รับสต๊อกสองรอบ ถ้าบันทึกสถานะล้ม สต๊อกขยับแล้วแต่เอกสารยังค้าง | `WasteService.approve`, `RequisitionsService.fulfill`, `PurchasingService.receive` ส่วน `StockCountsService.approve` ทำถูกแล้ว ใช้เป็นต้นแบบ |
| A2 | "วันนี้/เดือนนี้" และตัวกรองวันที่ใช้เวลาเครื่อง server ไม่ใช่เวลาไทย | ถ้า server เป็น UTC รายงานวันที่ 22 จะนับ 07:00 วันที่ 22 ถึง 07:00 วันที่ 23 | รันจริงด้วย `TZ=UTC`: `buildDateRangeQuery` คืน `2026-12-22T00:00Z` ควรเป็น `2026-12-21T17:00Z` กระทบ `date-range.util`, `reports.service`, `dashboard*`, `ledger.util`, เลขที่เอกสาร และวันที่ในไฟล์ export |
| A3 | รายงาน inventory, waste, cost, cost-breakdown, zone, requisition, ledger รับ `zoneId` โดยไม่มี `@ZoneScope` | MANAGER และ VIEWER (ไม่ใช่สิทธิ์ทุกโซน) เรียกดูโซนนอกสิทธิ์ได้ | `reports.controller.ts` ส่วน `usage-variance` ทำถูกแล้ว |

A2: ยังไม่ได้ตรวจว่า Render ตั้ง `TZ` ไว้หรือไม่ ไม่มีการตั้งใน repo ส่วน `cost-breakdown` ใช้เวลาไทยแต่ `/reports/cost` ใช้เวลา server สองหน้านี้จึงไม่ตรงกันได้บน UTC

### 1.2 Performance

| # | พบ | หลักฐาน | ความมั่นใจ |
|---|---|---|---|
| P1 | ทุกหน้ารวมใน JS ก้อนเดียว 1,408 kB (gzip 382 kB) ไม่มี `lazy` เลย | ทดลองแยก route: โหลดครั้งแรกเหลือ **166 kB gzip (-57%)** หน้า Dashboard แยกเป็น 112 kB (เป็นหน้าเดียวที่ใช้ recharts) | วัดจริง |
| P2 | `/inventory/overview` มี 2 aggregation ที่อ่าน movement ย้อนหลังทั้งหมดทุกครั้ง (ราคาซื้อล่าสุด, เคลื่อนไหวล่าสุด) | ถูกเรียกจาก service อื่น 5 จุดและหน้าเว็บ 3 หน้า เช่น หน้ารับสินค้าเรียกเพื่อใช้ฟิลด์เดียว และหน้ารายละเอียดวัตถุดิบเรียกเพื่อใช้แถวเดียว ยิ่งใช้นานยิ่งช้า | อ่านโค้ด |
| P3 | ป้ายตัวเลขที่เมนูดึง `/dashboard/owner` ทั้งก้อนทุก 60 วิ **ในทุกหน้า** | endpoint นี้ยิงงานขนาน 13 ชุด แต่เมนูใช้แค่ 4 ตัวเลข | อ่านโค้ด |
| P4 | query ทีละรายการ: `resolveQuantity`/`findByIdWithUnit` ใน loop | ตรวจนับ 205 รายการ = ราว 410 query ก่อนบันทึก ทั้งที่ทำได้ใน 2 query พบใน inventory, transfers, requisitions, purchasing, stock-counts และการแจ้งเตือนของใกล้หมด | อ่านโค้ด |
| P5 | `stockMovements` ไม่มี index `createdAt` เดี่ยว แต่มีหน้าที่เรียง/กรองด้วย `createdAt` อย่างเดียว และมี index ซ้ำซ้อน 4 ตัว | `recentMovements`, `overview` ส่วน `ingredientId`, `zoneId`, `movementType`, `supplierId` เดี่ยว ๆ ถูกครอบด้วย index คู่อยู่แล้ว ทุกการเขียนสต๊อกจึงจ่ายฟรี | อ่านโค้ด ยังไม่ได้รัน `explain` |
| P6 | master data (วัตถุดิบ/โซน/หน่วย/Supplier) ถูกเขียน `useQuery` ซ้ำราว 97 จุด หมดอายุใน 30 วิ | เปลี่ยนหน้าแล้วโหลดรายการวัตถุดิบทั้งหมดใหม่บ่อย ทั้งที่แทบไม่เปลี่ยน | นับจริง |
| P7 | `DataTable` สร้าง DOM สองชุด (ตาราง + การ์ดมือถือ) แล้วซ่อนชุดหนึ่งด้วย CSS และการ์ดมือถือทุกใบใช้ `backdrop-filter: blur` | หน้าของเสียดึงได้ถึง 500 แถว = render 1,000 ชุด และมือถือต้องเบลอหลายร้อยใบ | อ่านโค้ด |

### 1.3 โค้ดซ้ำ

- **BE:** `round2` 11 ชุด, `round4` 4 ชุด, `isDuplicateKeyError` 5 ชุด (บวกเช็ก 11000 แบบ inline อีก 4), สร้างเลขที่เอกสาร + retry 5 ชุด, `reports.service.ts` ยาว 1,377 บรรทัด
- **FE:** state "กำลังบันทึก" + try/catch/toast/invalidate เขียนมือ (51 state แต่ใช้ `useMutation` แค่ไฟล์เดียว), สร้าง `new Map` จาก master data 45 จุดใน 26 ไฟล์, หน้า CRUD แบบ modal 7 หน้า, แปลงช่วงวันที่ `?? undefined` 30 จุด, ตารางเขียนเอง 16 ไฟล์, หน้าอื่น import helper จาก `pages/inventory/components` 8 ไฟล์
- **ตาข่ายนิรภัย:** ไม่มี CI, FE ไม่มี test เลย, e2e ของ API ยังเป็นไฟล์ตัวอย่าง "Hello World"

## Global Constraints

- Node >= 22 ข้อความที่ผู้ใช้เห็นเป็นภาษาไทย ชื่อในโค้ดเป็นอังกฤษ
- PR refactor ห้ามเปลี่ยนพฤติกรรม, response หรือหน้าตา การแก้บั๊กแยก PR เสมอ
- การเปลี่ยนสต๊อกทุกครั้งผ่าน `InventoryService` ใน `withTransaction`
- ห้ามรัน seed เต็มหรือ `SEED_RESET_ROLES` บน `meena_prod` การลบ index/backfill บน prod ต้อง backup และขออนุมัติก่อน
- ไม่เพิ่ม runtime dependency
- งานแตกจาก `develop` หลังดึงล่าสุด branch ละ 1 task

## Review Focus

1. กดอนุมัติ/จ่าย/รับซ้ำสองครั้งพร้อมกัน: สต๊อกขยับครั้งเดียว อีกคำขอได้ 409 ภาษาไทย (Task 2)
2. ทำรายการช่วง 00:00-06:59 เวลาไทย: อยู่ในวันไทยที่ถูกต้องแม้ server เป็น UTC (Task 3)
3. เปิดแท็บค้างไว้ตอน deploy ใหม่แล้วกดเข้าหน้าที่ยังไม่โหลด: โหลดใหม่เองหนึ่งครั้ง ไม่ค้างจอขาว (Task 5)
4. รับสินค้าแล้วไปหน้าอื่นทันที: ต้นทุนและยอดเป็นค่าใหม่ แม้ cache นานขึ้น (Task 6)
5. ส่งวัตถุดิบที่ไม่มีอยู่หรือซ้ำกันในรายการเดียว: ได้ error และผลเหมือนก่อนทำ batch (Task 8)

---

## 2. เป้าหมายที่ตรวจได้

| ตัวชี้วัด | ปัจจุบัน | เป้า |
|---|---|---|
| JS โหลดครั้งแรก (gzip) | 382 kB | <= 180 kB, CI แจ้ง fail ถ้าเกิน |
| query ก่อนบันทึกตรวจนับ 205 รายการ | ~410 | <= 5 |
| งาน DB ต่อรอบของป้ายเมนู | 13 ชุด | 4 count |
| `/inventory/overview` ที่ 200,000 movements | วัดใน Task 1 | p95 <= 300 ms บนเครื่อง dev |
| แถว DOM ใน `DataTable` | 2 เท่าของข้อมูล | 1 เท่า แสดงครั้งละ 50 |

## 3. ลำดับงาน

| เฟส | Task | ความเสี่ยง |
|---|---|---|
| 0 ตาข่ายนิรภัย | 1 | ต่ำ |
| 1 ความถูกต้อง | 2, 3, 4 | กลาง: ตัวเลขรายงานอาจเปลี่ยน |
| 2 Performance | 5, 6, 7, 8, 9, 10 | ต่ำ-กลาง |
| 3 Refactor BE | 11, 12 | ต่ำ |
| 4 Refactor FE | 13, 14, 15 | ต่ำ |
| 5 Rules | 16 (ทยอยใส่พร้อมแต่ละเฟส) | ไม่มี |

Task 5 ไม่ขึ้นกับงานอื่นและเห็นผลทันที ทำคู่กับเฟส 0 ได้

---

### Task 1: CI, test ฝั่งเว็บ และชุดวัด performance

**Files:** Create `.github/workflows/ci.yml`, `apps/web/vitest.config.ts`, `apps/api/test/integration/setup.ts`, `apps/api/scripts/bench-reads.ts` · Modify `apps/web/package.json`, `apps/api/package.json` · Replace `apps/api/test/app.e2e-spec.ts`

**Produces:** `npm run test --workspace apps/web`, `npm run test:integration` และ `npm run bench` (workspace api), `startReplSet(): Promise<{ uri: string; stop(): Promise<void> }>`

- [x] เพิ่ม Vitest แล้วเขียน test ของ `utils/units.ts`, `utils/dateRange.ts`, `planPick.ts`, `features/scan/barcode.ts` ตามพฤติกรรมปัจจุบัน (ยกเว้น `dateRange.ts` ทุกไฟล์มีตรรกะคู่ขนานกับ API)
- [x] ใช้ `MongoMemoryReplSet` (transaction ต้องเป็น replica set) แทน e2e "Hello World" ด้วย test: login แล้ว `GET /api/zones` ได้ `{ success: true, data: [...] }`, ไม่มี token ได้ 401
- [x] `bench-reads.ts` สร้าง 205 วัตถุดิบ, 6 โซน, 200,000 movements ในฐานข้อมูลชั่วคราวเท่านั้น แล้วพิมพ์ p50/p95 และ `totalDocsExamined` ของ overview, dashboard owner, insights, ledger, รายการ movements บันทึกผลลงท้ายเอกสารนี้
- [x] CI บน pull request ด้วย Node 22: ESLint แบบไม่ `--fix`, oxlint, type check, unit test (รัน API ทั้งที่ `TZ=UTC` และ `TZ=Asia/Bangkok`), integration test, build ทั้งสองแอป, เช็กขนาด bundle
- [x] ตรวจว่า prod บีบอัด JSON แล้วหรือยังจาก header `content-encoding` ของ `/api/...` ผ่าน Vercel ถ้ายัง ให้เปิดงานแยก

### Task 2: อนุมัติ/จ่าย/รับ เป็น atomic

**Files:** Modify `waste/waste.service.ts` (`approve`, `reject`), `requisitions/requisitions.service.ts` (`approve`, `reject`, `cancel`, `fulfill`), `purchasing/purchasing.service.ts` (`receive`) · Test `apps/api/test/integration/concurrent-approvals.spec.ts`

- [x] เขียน test ให้ fail ก่อน: สต๊อก 10, ของเสีย 3, `Promise.allSettled([approve, approve])` คาดว่าสำเร็จ 1, `ConflictException` 1, คงเหลือ 7, movement `WASTE` 1 แถว ทำแบบเดียวกันกับ `fulfill` และ `receive`
- [x] เพิ่ม test: บังคับให้การบันทึกสถานะล้ม แล้วสต๊อกและ movement ต้องไม่เปลี่ยน
- [x] ของเสีย: `updateOne({ _id, status: 'PENDING_APPROVAL' }, ..., { session })` เป็นคำสั่งแรกใน transaction ถ้า `modifiedCount !== 1` โยน `ConflictException('รายการนี้ถูกจัดการไปแล้ว กรุณาโหลดหน้าใหม่')`
- [x] PO และใบเบิก: อ่านเอกสารใหม่ด้วย `session` ใน callback, ตรวจจำนวนคงเหลือ, คำนวณยอด, `save({ session })` ในรอบเดียว (retry จึงอ่านค่าใหม่ ไม่บวกซ้ำ) ใบเบิกใช้ `inSameTransaction` ของ `executeTransfer` ที่มีอยู่
- [x] audit และ notification ทำหลัง commit เท่านั้น รัน unit + integration test ให้ผ่าน

### Task 3: เวลาไทยที่เดียวทั้งระบบ

**Files:** Modify `common/utils/date-range.util.ts`, `common/utils/business-date.util.ts`, `reports/reports.service.ts`, `reports/operational-reports.service.ts`, `reports/ledger.util.ts`, `dashboard/dashboard.service.ts`, `dashboard/dashboard-insights.util.ts`, `export/format.util.ts` · Test spec ข้างไฟล์

**Produces:** `BUSINESS_TIME_ZONE = 'Asia/Bangkok'`, `endOfBusinessDate(date: string): Date`, `startOfBusinessWeek(date: string): string` (เริ่มวันจันทร์) โดย `buildDateRangeQuery` คง signature เดิม

- [x] test ที่ `TZ=UTC`: `buildDateRangeQuery('2026-12-22', '2026-12-22')` = `2026-12-21T17:00:00.000Z` ถึง `2026-12-22T16:59:59.999Z`, movement ที่ `2026-12-21T18:00Z` อยู่วันที่ 22, เลขที่เอกสารที่ `2026-12-31T18:00Z` เป็นปี 2027
- [x] แทน `getFullYear/getMonth/getDate/setHours` และ `resolvedOptions().timeZone` ในไฟล์ข้างต้นด้วย helper และใส่ `timeZone` ใน formatter ของ export
- [x] test ว่ายอดรวม `/reports/cost` เท่ากับ `/reports/cost-breakdown` ในช่วงเดียวกัน
- [ ] เทียบรายงานก่อน/หลังบน dev แล้วแจ้งร้านว่าตัวเลขย้อนหลังอาจเลื่อนข้ามวัน (ข้อมูลดิบไม่เปลี่ยน)

### Task 4: Zone scope ของรายงาน

**ต้องให้เจ้าของตัดสินใจ:** MANAGER/VIEWER ควรเห็นรายงานทั้งร้านหรือเฉพาะโซนตัวเอง ข้อเสนอคือเฉพาะโซนตัวเองตาม `plan.md` ถ้าต้องการทั้งร้าน ให้เปิด "ทุกโซน" ที่ role แทน

**Files:** Modify `reports/reports.controller.ts`, `reports/reports.service.ts`, `reports/operational-reports.service.ts`, `reports/cost-breakdown.service.ts` · Create `common/utils/zone-access.util.ts`

**Produces:** `resolveZoneIds(user: RequestUser, zoneId?: string): string[] | undefined` (`undefined` = ทุกโซน)

- [ ] test: ผู้ใช้โซน A ขอโซน B ได้ 403 ทั้งดูและ export, ไม่ส่ง `zoneId` ได้เฉพาะโซน A, Owner ได้ทั้งหมด
- [ ] ใส่ `@ZoneScope({ source: 'query', field: 'zoneId', optional: true })` ทุก endpoint ที่รับ `zoneId` รวม export แล้วส่ง `zoneIds` ต่อให้ service

### Task 5: แยก bundle ตามหน้า

**Files:** Modify `apps/web/src/app/router.tsx`, `apps/web/src/main.tsx`, `apps/web/src/layouts/AppLayout.tsx` · Create `apps/web/src/app/lazyPage.ts`, `apps/web/scripts/check-bundle.mjs`

**Produces:** `lazyPage(load: () => Promise<Record<string, ComponentType>>, name: string)`

- [x] ทุกหน้าเป็น lazy ยกเว้น `LoginPage`, `HomePage`, `NotFoundPage` วาง `Suspense` รอบ outlet เพื่อให้เมนูไม่หายระหว่างโหลด
- [x] ฟัง `vite:preloadError` แล้ว reload หนึ่งครั้ง (จำใน `sessionStorage` กันวนซ้ำ) เพราะ `vercel.json` ส่ง `index.html` กลับมาแทน chunk เก่าที่หายไป
- [x] โหลดล่วงหน้าเมื่อ hover/focus เมนู และโหลดหน้าใน `QUICK_ACTIONS` ที่ผู้ใช้มีสิทธิ์ตอนเครื่องว่าง
- [x] `check-bundle.mjs` รวม gzip ของ script และ modulepreload ใน `dist/index.html` เกิน 180 kB ให้ exit 1
- [x] เปิดทุก route ใน browser pane ทั้ง desktop และมือถือ console ต้องไม่มี error

### Task 6: Cache และ invalidation ที่เดียว

**Files:** Create `apps/web/src/api/queryKeys.ts`, `apps/web/src/api/invalidation.ts` · Modify `hooks/useMasterData.ts` และ 27 ไฟล์ที่ query วัตถุดิบเอง

**Produces:** `queryKeys`, `useIngredients()`, `useUnits()`, `useZones()`, `useSuppliers()`, `useCategories()` (คืน `{ rows, byId, nameOf, isLoading, error, refetch }`), `invalidateAfter(client, event)` โดย `event: 'stockChanged' | 'requisitionChanged' | 'purchaseChanged' | 'wasteChanged' | 'countChanged' | 'salesChanged' | 'masterDataChanged'`

- [ ] test: `stockChanged` ครอบคลุม `inventory`, `stock-movements`, `dashboard`, `insights`, `procurement`, `reports`, `ingredients` (ต้นทุนเฉลี่ยเปลี่ยนเมื่อรับของ)
- [ ] master data ใช้ `staleTime` 5 นาที ข้อมูลสต๊อกคง 30 วิ
- [ ] เปลี่ยนทีละโดเมน จน `grep "queryKey: \['ingredients'\]"` เหลือเฉพาะ hook และคงเงื่อนไข permission เดิมไว้

### Task 7: ตัวเลขรออนุมัติแบบเบา

**Files:** Modify `dashboard/dashboard.controller.ts`, `dashboard/dashboard.service.ts`, `apps/web/src/hooks/usePendingCounts.ts`, `apps/web/src/api/endpoints/dashboard.ts`

**Produces:** `GET /dashboard/pending` คืน `{ requisitions, purchaseOrders, waste, stockCounts }` สิทธิ์ `dashboard.read` เท่าเดิม

- [x] test ว่าตัวเลขเท่ากับ `operations.pending` ของ `/dashboard/owner` และเรียกแค่ 4 `countDocuments`
- [x] เมนูใช้ endpoint ใหม่ทุก 60 วิ, invalidate ผ่าน `invalidateAfter`, `/dashboard/owner` เรียกเฉพาะหน้า Dashboard

### Task 8: เลิก query ทีละรายการ

**Files:** Modify `ingredients/ingredients.service.ts`, `inventory/inventory.service.ts`, `transfers`, `requisitions`, `purchasing`, `stock-counts` services

**Produces:** `findManyWithUnit(ids: string[]): Promise<Map<string, IngredientWithUnit>>`, `resolveQuantities(items: Array<{ ingredientId: string; quantity: number; unitId?: string | null }>): Promise<ResolvedQuantity[]>` (ลำดับตรงกับ input)

- [x] test ว่า `resolveQuantities` ให้ผลเท่ากับ `resolveQuantity` ทีละตัว ทั้งหน่วยหลัก, แพ็ก, กรัม/กิโล, วัตถุดิบซ้ำ และ error ภาษาไทยเดิมเมื่อไม่พบ
- [x] test ว่า 205 รายการใช้ query ไม่เกิน 5 ครั้งใน `StockCountsService.create`
- [x] แปลง 5 service และเปลี่ยน `notifyStockRunningLow` ให้รวมยอดทุกวัตถุดิบด้วย aggregation เดียว
- [x] คงการเขียนใน transaction เป็นลำดับ (`for ... await`) เพราะ session เดียวรันขนานไม่ได้

### Task 9: Index และ overview

**Files:** Modify `stock-movements/schemas/stock-movement.schema.ts`, schema ของ transfers, waste, requisitions, purchasing, stock-counts, `inventory/stock-overview.service.ts`, `insights/ingredient-insight.service.ts` · Create `apps/api/scripts/sync-indexes.mjs`

- [x] เพิ่ม `{ createdAt: -1 }` ให้ collection ที่รายการรวมเรียงด้วยวันที่อย่างเดียว ยืนยันด้วย `explain` ใน bench ว่าไม่เป็น `COLLSCAN` ตัวไหนไม่ช่วยให้ตัดออก
- [x] ถอด index เดี่ยวที่ซ้ำ 4 ตัวออกจาก schema `stockMovements` script มี `--dry-run` เป็นค่าเริ่มต้นและแสดงชื่อ index ก่อนลบ (Mongoose สร้าง index ใหม่เองแต่ไม่ลบของเก่า)
- [x] `getOverview(options: { zoneIds?: string[]; ingredientIds?: string[] })` กรองตั้งแต่ `$match` แล้วให้หน้ารายละเอียดวัตถุดิบส่ง id เดียว
- [x] วัดที่ 200,000 movements ถ้า p95 ยังเกิน 300 ms จึงเก็บ `ZoneStock.lastMovedAt` และราคาซื้อล่าสุดบน `Ingredient` โดยเขียนใน transaction เดิม พร้อม script backfill ถ้าผ่านเป้าแล้ว **ไม่ต้องทำ**

### Task 10: ตารางและมือถือ

**Files:** Modify `components/DataTable.tsx`, `index.css` · Create `hooks/useMediaQuery.ts` · Test `components/DataTable.test.tsx`

- [ ] test: 120 แถว render 50 แถวชุดเดียว กด "แสดงเพิ่ม" ได้ 100
- [ ] render ตารางหรือการ์ดอย่างใดอย่างหนึ่งตามจอ (`min-width: 640px`) และตอนพิมพ์ต้องได้ตารางครบทุกแถว
- [ ] การ์ดในรายการใช้พื้นทึบสีเดียวกันแทน blur ส่วน `Card`, `Modal`, เมนู คง `glass` เดิม แสดงภาพเทียบก่อน merge

### Task 11: Helper กลางฝั่ง API

**Files:** Create `common/utils/number.util.ts`, `common/utils/mongo-error.util.ts`, `common/utils/document-code.util.ts` พร้อม spec

**Produces:** `round2(value)`, `round4(value)`, `isDuplicateKeyError(error: unknown): boolean`, `createWithCode<T>(options: { prefix: 'PO' | 'REQ' | 'PRD' | string; count: (pattern: RegExp) => Promise<number>; create: (code: string) => Promise<T>; conflictMessage: string }): Promise<T>`

- [ ] ย้ายสำเนาเดิมทั้งหมดมาใช้ของกลาง คงรูปแบบ `PREFIX-ปี-0001`, จำนวน retry และข้อความเดิม ใน `createWithCode` ต้อง retry เฉพาะ error จากการสร้างเอกสาร ไม่รวมการแจ้งเตือน/audit ที่ตามมา
- [ ] คงการปัดแบบอื่น (9 ตำแหน่งใน `base-unit-change.util`, เปอร์เซ็นต์) ไว้ที่เดิม

### Task 12: แยก `reports.service.ts`

**Files:** Create `reports/services/{zone,requisition,inventory,purchase,waste,cost,comparison}-report.service.ts`, `reports/report-period.util.ts`, `reports/dto/report-query.dto.ts` · Modify `reports.controller.ts`, `reports.module.ts`

- [ ] ย้ายทีละรายงานพร้อม test เดิม ห้ามแก้ aggregation ระหว่างย้าย แล้วลบ `reports.service.ts`
- [ ] DTO ตรวจ `dateFrom`, `dateTo` ด้วย `IsCalendarDate` และ id ด้วย `IsMongoId` แทน `@Query` ทีละตัว
- [ ] เทียบ JSON ทุก endpoint ก่อน/หลังบนข้อมูลชุดเดียวกัน ต้องเหมือนกันทุก byte

### Task 13: Hook และ component กลางฝั่งเว็บ

**Files:** Create `hooks/useSaveAction.ts`, `components/StatusBadge.tsx`, `components/RowAction.tsx`, `components/ReportToolbar.tsx`, `utils/ingredientFormat.ts` · Modify `utils/dateRange.ts`

**Produces:**
- `useSaveAction<TArgs, TResult>({ action, success, invalidate, onSuccess }): { run, isSaving }` สร้างบน `useMutation` แสดง toast, กันกดซ้ำ และเรียก `invalidateAfter`
- `<StatusBadge status />`, `<RowAction icon tone onClick>`, `<ReportToolbar range onRangeChange zone? supplier? onExport? />`
- `toDateParams(range: DateRangeValue): { dateFrom?: string; dateTo?: string }`

- [ ] test `useSaveAction`: กดสองครั้งติดกันเรียก action ครั้งเดียว, error แสดงข้อความจาก `getErrorMessage`, invalidate เมื่อสำเร็จ
- [ ] ย้าย `getBaseUnitName`, `buildUnitNameByCode` และ helper ที่หลายโดเมนใช้จาก `pages/inventory/components/inventoryFormat.ts` ไป `utils/ingredientFormat.ts`
- [ ] แปลงหน้ารายงานทั้งหมดไปใช้ `ReportToolbar` และ `toDateParams`

### Task 14: หน้า master data

**Files:** Create `hooks/useCrudEditor.ts`, `components/FormModal.tsx` · Modify Units, Categories, Zones, Suppliers, Users, Roles

**Produces:** `useCrudEditor<T extends { _id: string }, V>({ form, emptyValues, toValues, create, update, invalidate, messages })` คืน `{ editing, openCreate, openEdit, close, submit, isSaving }`

- [ ] เริ่มที่ Units และ Categories ตรวจ เพิ่ม/แก้/ปิดโดยไม่บันทึก/รหัสซ้ำ แล้วจึงทำหน้าที่เหลือ
- [ ] `IngredientsPage` ซับซ้อนกว่า ใช้เฉพาะ `FormModal` ไม่ฝืนเข้า hook
- [ ] ไม่ทำ "หน้า CRUD สำเร็จรูป" ที่รับ config ทั้งหน้า และไม่ทำ base class ฝั่ง API สำหรับ units/categories เพราะแต่ละตัวยาวแค่ราว 50 บรรทัด อ่านตรง ๆ ง่ายกว่า

### Task 15: แตกหน้าใหญ่

**Files:** `StockInPage` (695 บรรทัด), `DashboardPage`, `ProductionForm`, `RecipesPage`, `CreateRequisitionPage`, `RequisitionDetailPage`, `StockOutPage`

- [ ] แยกตรรกะคำนวณเป็นไฟล์ pure เช่น `pages/inventory/receiveLines.ts` (`quantityError`, `expiryError`, `shortLines`, `lineTotal`) เขียน test ก่อนย้าย แล้วแยก UI เป็น `ReceiveLineRow`, `ReceiveSummary`, `ReceiveHistory`
- [ ] คงกรณีบันทึกครึ่งเดียว: รับ PO สำเร็จแต่ของนอกใบล้ม ต้องเหลือเฉพาะของนอกใบ ห้ามรับ PO ซ้ำ
- [ ] ทำ PR ละหน้า ตรวจใน browser pane ทั้งสองขนาดจอ

### Task 16: Rules และเอกสาร

- [ ] ใส่ rules ในหัวข้อ 4 ลง `CLAUDE.md` **พร้อม PR ที่ทำให้กฎนั้นเป็นจริง** ไม่ใส่ล่วงหน้า
- [ ] ย้ายรายละเอียดรายโมดูลจาก `CLAUDE.md` (23 kB ถูกโหลดทุก session) ไป `apps/api/CLAUDE.md` และ `apps/web/CLAUDE.md` ให้ไฟล์ root เหลือคำสั่ง, กฎข้ามแอป และ environment โดยไม่ทิ้งเนื้อหา
- [ ] แปลงกฎที่เครื่องตรวจได้เป็น lint: ESLint `no-restricted-syntax` สำหรับ `getFullYear/getMonth/getDate/setHours`, oxlint ห้าม import ข้ามโดเมนจาก `@/pages/*`
- [ ] ถ้าหน้าจอเปลี่ยน อัปเดต `docs/USER_GUIDE.md` และบทความ help ที่คู่กัน

---

## 4. ร่าง rules สำหรับ CLAUDE.md

```markdown
## Engineering rules

### Both apps
- Refactor PRs change no behavior, response or look. Bug fixes go in their own PR with a failing test first.
- Search `common/` (api) or `components/`, `hooks/`, `utils/` (web) before writing a helper. Extract on the third copy, not the first.
- Prefer small typed helpers to generic frameworks: no base CRUD service, no config-driven page.
- Around 300 lines, a file should be split by responsibility; pure calculation goes in its own tested file.
- Performance changes come with a before/after number from `npm run bench` or the bundle check.

### API
- A document's status change and its stock movement happen in the same transaction. Claim the status with a conditional update (`{ _id, status: <expected> }`) and throw `ConflictException` when nothing matched. Audit and notify after commit.
- Transaction callbacks may run twice: read state inside them with the session, never mutate objects captured from outside.
- Never use the server's local time (`getFullYear`, `getMonth`, `setHours`...). Use `business-date.util.ts` and `buildDateRangeQuery`; the API must give the same answer under any `TZ`.
- Every endpoint that accepts a `zoneId`, exports included, has `@ZoneScope`; when it is omitted, use `resolveZoneIds(user)`.
- No query per item: load lists with `findManyWithUnit` / `resolveQuantities`. Writes inside one session stay sequential.
- A read path must not scan all of `stockMovements`: bound it by date or ingredient, and check new queries with `explain`. An index must serve a named query; a single-field index that prefixes a compound one is redundant.
- Every list has a limit. Polled endpoints return only what the poller shows.
- Shared helpers: `round2`/`round4`, `isDuplicateKeyError`, `createWithCode`.

### Web
- Pages are lazy (`lazyPage`); first-load JS stays under 180 kB gzip. Heavy libraries are imported only from the page that needs them.
- Master data comes from `hooks/useMasterData.ts`; query keys from `api/queryKeys.ts`. No inline `useQuery` for ingredients, units, zones, suppliers or categories.
- Saves go through `useSaveAction`, and cache refreshes through `invalidateAfter(event)`, not hand-written key lists.
- Use `DataTable`/`CompactTable`, `StatusBadge`, `RowAction`, `ReportToolbar`, `FormModal`. Write a raw `<table>` only for editable grids or printed documents.
- `pages/<domain>` never imports from another domain's page folder; shared code moves to `components/`, `features/`, `hooks/` or `utils/`.
- No `backdrop-filter` on repeated rows or cards.
```

## 5. สิ่งที่ตั้งใจไม่ทำ

- **Cache สิทธิ์ผู้ใช้ใน JWT guard:** ตอนนี้อ่าน user + role ทุก request แต่ทำให้ถอนสิทธิ์มีผลทันที จะทำเมื่อผลวัดชี้ว่าเป็นคอขวด
- **Redis, microservice, SSR, เปลี่ยน state library, shared package:** เกินขนาดของระบบร้านเดียว
- **Virtualized list:** แสดงครั้งละ 50 แถวเพียงพอ

## 6. ผลวัด (เติมระหว่างทำ)

| วันที่ | รายการ | ก่อน | หลัง |
|---|---|---|---|
| 2026-12-22 | JS โหลดครั้งแรก (gzip, ทดลองนอก repo) | 382 kB | 166 kB |
| 2026-12-22 | production ตอบ JSON แบบบีบอัด (brotli) อยู่แล้ว | ไม่ต้องทำเพิ่ม | - |

`npm run bench` บนเครื่อง dev กับ MongoDB ในหน่วยความจำ 200,000 movements (เวลาบน Atlas จะช้ากว่านี้ ให้ดูจำนวนเอกสารที่อ่านเป็นหลัก):

| การอ่าน | p95 ก่อน | เอกสารที่อ่านก่อน | p95 หลัง | เอกสารที่อ่านหลัง |
|---|---|---|---|---|
| inventory overview | 42 ms | 441,437 | 43 ms | 20,786 |
| หน้ารายละเอียดวัตถุดิบ | 40 ms | 442,474 | 4 ms | 1,082 |
| dashboard owner | 8 ms | 13,746 (18 query) | 8 ms | 13,752 (ไม่ได้แก้ แต่เมนูไม่เรียกแล้ว) |
| dashboard insights | 70 ms | 213,782 | 9 ms | 13,793 |
| ledger 30 วัน | 17 ms | 11,621 | 18 ms | 11,623 |
| รายการ movements | 43 ms | 200,000 | 1 ms | 200 |
