# ประกาศอัปเดต ("มีอะไรใหม่") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** พนักงานเห็นเองในระบบว่ามีอะไรใหม่หลัง deploy โดยไม่ต้องมีใครเดินบอก

**Architecture:** เนื้อหาประกาศเป็นไฟล์ TypeScript ในเว็บ ส่วน API เก็บแค่ว่าใครรับทราบเรื่องไหนแล้ว ฟังก์ชันล้วนเป็นตัวเลือกว่าจะขึ้นแถบหรือกล่อง และ component ชุดเดียวที่โหลดแยกจากไฟล์แรกเป็นตัวแสดงใน `AppLayout`

**Tech Stack:** NestJS + Mongoose, React 19 + TanStack Query + Tailwind v4, Jest (API), Vitest + Testing Library (เว็บ) ไม่เพิ่ม dependency

**Spec:** `docs/superpowers/specs/2026-12-23-release-announcements-design.md`
**Mockup:** https://claude.ai/artifact/TGedSchseXVuEMaxaZ4Tqj

## Global Constraints

- Node ≥ 22, ข้อความบนจอเป็นภาษาไทย ชื่อในโค้ดเป็นภาษาอังกฤษ
- First-load JS ไม่เกิน 180 kB gzip (`npm run check:bundle`)
- ไม่เพิ่มสิทธิ์ใหม่ ไม่มี `ZoneScope` ไม่ต้องรัน seed บน prod
- `announcementReads` ไม่มี TTL
- แถบทั้งหมดใช้ `print:hidden` และไม่โหลดหน้าใหม่เองอัตโนมัติ
- `Modal` ที่มีอยู่เดิมทุกจุดต้องทำงานเหมือนเดิม
- ใช้ utility และ component เดิม: `glass`, `Modal`, `Button`, `PageHeader`, `Badge`, `EmptyState`
- ทุก commit ลงท้ายด้วย `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`

## Review Focus

1. แท็บเก่าโหลดไฟล์ส่วนประกาศไม่ได้หลัง deploy → หน้าจออื่นต้องใช้งานได้ปกติ (Task 3)
2. API ยังเป็นเวอร์ชันเก่า ตอบ 404 → ไม่ขึ้นประกาศและไม่ขึ้น error (Task 3)
3. เปิดเรื่องเดียวจากกล่องรวม → กล่องต้องไม่เด้งซ้ำทันทีบนหน้าที่เพิ่งไปถึง และเรื่องที่เหลือกลับมาตอนโหลดครั้งหน้า (Task 3)
4. กดรับทราบพร้อมกันจากสองแท็บ → ทั้งสองคำขอสำเร็จ และเก็บแถวเดียว (Task 1)
5. ประกาศมีปุ่มไปหน้าที่ผู้ใช้เปิดไม่ได้ → เห็นประกาศได้ แต่ไม่เห็นปุ่ม (Task 2, 3)

## โครงไฟล์

| ไฟล์ | หน้าที่ |
|---|---|
| `apps/api/src/announcements/*` | โมดูลเก็บและอ่านการรับทราบ |
| `apps/web/src/features/announcements/announcements.ts` | type และเนื้อหาประกาศ |
| `.../pickAnnouncements.ts` | กฎว่าใครเห็นอะไร และขึ้นแบบไหน |
| `.../useAnnouncements.ts` | โหลดสถานะ บันทึกการรับทราบ |
| `.../AnnouncementArea.tsx` | แถบและกล่องประกาศ (default export) |
| `.../AnnouncementDetails.tsx` | เนื้อหาเรื่องเดียว และรายการหลายเรื่อง |
| `.../newVersion.ts`, `useNewVersion.ts` | ตรวจว่ามีเวอร์ชันใหม่ |
| `apps/web/src/api/endpoints/announcements.ts` | เรียก API |
| `apps/web/src/pages/WhatsNewPage.tsx` | หน้าย้อนอ่าน |

---

### Task 1: API เก็บการรับทราบ

**Files:**
- Create: `apps/api/src/announcements/announcements.module.ts`, `announcements.controller.ts`, `announcements.service.ts`, `dto/mark-announcements-read.dto.ts`, `schemas/announcement-read.schema.ts`
- Modify: `apps/api/src/app.module.ts` (เพิ่ม `AnnouncementsModule`), `apps/api/CLAUDE.md` (หนึ่งย่อหน้าใต้ Help chat)
- Test: `apps/api/test/integration/announcements.int-spec.ts`

**Interfaces:**
- Consumes: `createTestApp`, `createUser`, `login` จาก `test/integration/test-app.ts`; `isDuplicateKeyError` จาก `common/utils/mongo-error.util.ts`
- Produces:
  - `GET /api/announcements/state` → `{ readIds: string[]; accountCreatedAt: string }` (ISO)
  - `POST /api/announcements/read` body `{ ids: string[] }` → `{ success: true }` สถานะ 201

- [ ] **Step 1: สร้าง branch**

```bash
git fetch origin && git switch -c feat/release-announcements origin/main
```

- [ ] **Step 2: เขียน integration test ที่ยังไม่ผ่าน**

ในไฟล์มี helper `getState(token)` และ `markRead(token, ids)` ส่ง `Authorization: Bearer` แบบเดียวกับ `auth.int-spec.ts` ผู้ใช้ `cook` และ `manager` มี `permissions: []`

```ts
const A = '2026-12-23-whats-new';
const B = '2026-12-24-repeat-requisition';

it('starts empty and says when the account was created', async () => {
  const { body } = await getState(cook).expect(200);
  expect(body.data.readIds).toEqual([]);
  expect(Date.now() - Date.parse(body.data.accountCreatedAt)).toBeLessThan(60_000);
});

it('remembers what one person has read, once, and only for them', async () => {
  await markRead(cook, [A, B]).expect(201);
  await markRead(cook, [A]).expect(201);
  expect((await getState(cook)).body.data.readIds.sort()).toEqual([A, B]);
  expect((await getState(manager)).body.data.readIds).toEqual([]);
});

it('accepts the same announcement from two tabs at once', async () => {
  const responses = await Promise.all(Array.from({ length: 8 }, () => markRead(manager, [A])));
  expect(responses.map((response) => response.status)).toEqual(Array(8).fill(201));
  expect((await getState(manager)).body.data.readIds).toEqual([A]);
});

it.each([
  ['nothing', []],
  ['more than 50', Array.from({ length: 51 }, (_, i) => `2026-12-23-item-${i}`)],
  ['an id in another shape', ['whats-new']],
  ['an overlong id', [`2026-12-23-${'a'.repeat(61)}`]],
  ['an object', [{ $ne: null }]],
])('refuses %s', async (_name, ids) => {
  await markRead(cook, ids as string[]).expect(400);
});

it('refuses a request without a token', async () => {
  await testApp.http().get('/api/announcements/state').expect(401);
  await testApp.http().post('/api/announcements/read').send({ ids: [A] }).expect(401);
});
```

- [ ] **Step 3: รันให้เห็นว่าไม่ผ่าน**

Run (ใน `apps/api`): `npm run test:integration -- announcements`
Expected: FAIL เพราะได้ 404

- [ ] **Step 4: เขียนโมดูล**

- `AnnouncementRead` ใช้ collection `announcementReads`: `userId: ObjectId`, `announcementId: string`, `readAt: Date` และ unique index `{ userId: 1, announcementId: 1 }`
- DTO: `ids` ใช้ `@IsArray`, `@ArrayMinSize(1)`, `@ArrayMaxSize(50)`, `@Matches(/^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,60}$/, { each: true })` พร้อมข้อความผิดพลาดภาษาไทย
- `AnnouncementsService.getState(userId: string): Promise<{ readIds: string[]; accountCreatedAt: Date }>` ใช้เวลาจาก `new Types.ObjectId(userId).getTimestamp()` จึงไม่ต้องอ่านเอกสารผู้ใช้
- `AnnouncementsService.markRead(userId: string, ids: string[]): Promise<void>` ใช้ `bulkWrite` แบบ upsert, `$setOnInsert: { readAt }`, `ordered: false` และมองข้าม `isDuplicateKeyError` เพราะแปลว่าอีกแท็บบันทึกไปแล้ว
- Controller ใช้ `@CurrentUser()` และไม่รับ `userId` จากผู้เรียก

- [ ] **Step 5: รันให้ผ่าน**

Run (ใน `apps/api`): `npm run test:integration -- announcements && npm run test && npm run lint:check && npm run typecheck`
Expected: PASS ทั้งหมด

- [ ] **Step 6: Commit**

```bash
git add apps/api docs/superpowers/specs/2026-12-23-release-announcements-design.md docs/superpowers/plans/2026-12-23-release-announcements.md
git commit -m "feat(api): remember which release announcements each user has read"
```

---

### Task 2: เนื้อหา กฎการเลือก และหน้า "มีอะไรใหม่"

**Files:**
- Create: `apps/web/src/features/announcements/announcements.ts`, `pickAnnouncements.ts`, `AnnouncementDetails.tsx`, `apps/web/src/pages/WhatsNewPage.tsx`
- Modify: `apps/web/src/constants/nav.ts`, `apps/web/src/app/pages.ts`, `apps/web/src/app/router.tsx`, `apps/web/src/layouts/AppLayout.tsx` (`SidebarContent`), `apps/web/src/components/CommandPalette.tsx`
- Test: `apps/web/src/features/announcements/pickAnnouncements.test.ts`, `announcements.test.ts`

**Interfaces:**
- Consumes: `hasNavPermission`, `getVisibleNavItems`, `QUICK_ACTIONS` จาก `constants/nav.ts`
- Produces:

```ts
// announcements.ts
interface AnnouncementBase {
  id: string
  /** YYYY-MM-DD, restaurant time. */
  date: string
  title: string
  summary: string
  steps?: string[]
  /** Any one of these is enough; missing = everyone. */
  permissions?: PermissionCode[]
  action?: { label: string; path: string }
}
export type Announcement =
  | (AnnouncementBase & { kind: 'new' })
  | (AnnouncementBase & { kind: 'changed'; before: string; after: string })
export const ANNOUNCEMENTS: Announcement[] // newest first

// pickAnnouncements.ts
export type Viewer = { isSuperScope: boolean; permissions: string[] }
export interface AnnouncementState { readIds: string[]; accountCreatedAt: string }
export type Presentation = { kind: 'none' } | { kind: 'bar' | 'dialog'; items: Announcement[] }
export function visibleTo(viewer: Viewer, all: Announcement[]): Announcement[]
export function unreadFor(viewer: Viewer, state: AnnouncementState, all: Announcement[]): Announcement[]
export function present(unread: Announcement[]): Presentation

// nav.ts
export const NAV_WHATS_NEW: { label: 'มีอะไรใหม่'; path: '/whats-new'; icon: LucideIcon } // Sparkles
export function canOpenPath(user: NavUser | null | undefined, path: string): boolean

// AnnouncementDetails.tsx
export function AnnouncementDetails(props: { item: Announcement }): ReactNode
```

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน**

`pickAnnouncements.test.ts` (มี helper `make(id, overrides)` ที่สร้างเรื่อง `kind: 'new'` วันที่ `2026-12-23`):

```ts
const cook = { isSuperScope: false, permissions: ['requisition.create'] }
const owner = { isSuperScope: true, permissions: [] }
const state = { readIds: [], accountCreatedAt: '2026-12-01T03:00:00.000Z' }

it('shows an item to holders of any listed permission, to the owner, or to everyone', () => {
  const items = [
    make('a', { permissions: ['requisition.create', 'waste.create'] }),
    make('b', { permissions: ['purchasing.approve'] }),
    make('c'),
  ]
  expect(visibleTo(cook, items).map((i) => i.id)).toEqual(['a', 'c'])
  expect(visibleTo(owner, items).map((i) => i.id)).toEqual(['a', 'b', 'c'])
})

it('leaves out what was read, and what came out on or before the day the account was made', () => {
  const items = [make('new', { date: '2026-12-24' }), make('read', { date: '2026-12-24' }), make('same-day')]
  // 18:00 UTC on the 22nd is already the 23rd in Bangkok.
  const joined = { readIds: ['read'], accountCreatedAt: '2026-12-22T18:00:00.000Z' }
  expect(unreadFor(cook, joined, items).map((i) => i.id)).toEqual(['new'])
})

it('uses a bar for news and a dialog, changes first, when a way of working changed', () => {
  const news = make('news')
  const change = make('change', { kind: 'changed', before: 'เดิม', after: 'ใหม่' })
  expect(present([])).toEqual({ kind: 'none' })
  expect(present([news])).toEqual({ kind: 'bar', items: [news] })
  expect(present([news, change])).toEqual({ kind: 'dialog', items: [change, news] })
})

it('knows which pages a user can open', () => {
  expect(canOpenPath(cook, '/requisitions/new')).toBe(true)
  expect(canOpenPath(cook, '/purchasing/new')).toBe(false)
  expect(canOpenPath(cook, '/whats-new')).toBe(true)
})
```

`announcements.test.ts` ตรวจ `ANNOUNCEMENTS` จริง:

```ts
it('has unique ids that start with the date, newest first', () => {
  const ids = ANNOUNCEMENTS.map((item) => item.id)
  expect(new Set(ids).size).toBe(ids.length)
  for (const { id, date } of ANNOUNCEMENTS) {
    expect(id).toMatch(/^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,60}$/)
    expect(id.startsWith(`${date}-`)).toBe(true)
    expect(new Date(date).toISOString().slice(0, 10)).toBe(date)
  }
  const dates = ANNOUNCEMENTS.map((item) => item.date)
  expect(dates).toEqual([...dates].sort().reverse())
})

it('links only to pages that exist, and says what changed', () => {
  const owner = { isSuperScope: true, permissions: [] }
  for (const item of ANNOUNCEMENTS) {
    if (item.action) expect(canOpenPath(owner, item.action.path)).toBe(true)
    if (item.kind === 'changed') expect(item.before.trim() && item.after.trim()).toBeTruthy()
  }
})
```

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน**

Run (ใน `apps/web`): `npm run test -- announcements`
Expected: FAIL เพราะยังไม่มีไฟล์

- [ ] **Step 3: เขียน `announcements.ts`, `pickAnnouncements.ts` และส่วนเพิ่มใน `nav.ts`**

- วันที่สร้างบัญชีแปลงเป็นวันของ `Asia/Bangkok` ก่อนเทียบ และแสดงเฉพาะ `item.date > accountDay`
- `canOpenPath` เป็นจริงสำหรับ `/home` และ `/whats-new` เสมอ นอกนั้นดูจาก `getVisibleNavItems` และ `QUICK_ACTIONS` ที่ผู้ใช้มีสิทธิ์
- `findNavItemForPath('/whats-new')` คืน `{ label: 'มีอะไรใหม่' }`
- ประกาศแรก: id `2026-12-23-whats-new`, `kind: 'new'`, หัวข้อ "มีของใหม่เมื่อไร ระบบจะบอกคุณเอง", สรุป "เมื่อระบบเพิ่มหรือเปลี่ยนอะไรที่เกี่ยวกับงานของคุณ จะมีแถบขึ้นตรงนี้ ย้อนอ่านได้ที่เมนู มีอะไรใหม่", ปุ่ม "เปิดหน้ามีอะไรใหม่" ไป `/whats-new` ถ้าไม่ได้ขึ้น prod ในวันที่ 23 ให้แก้ทั้ง `date` และ `id` เป็นวันที่ขึ้นจริงก่อน merge

- [ ] **Step 4: เขียนหน้าและทางเข้า**

- `AnnouncementDetails` แสดง `summary`, `steps` เป็นรายการลำดับ และกล่อง "เดิม" / "ตั้งแต่วันนี้" สำหรับ `changed`
- `WhatsNewPage` ใช้ `visibleTo` จัดกลุ่มตาม `date` หัวกลุ่มใช้ `formatCalendarDate` คำอธิบายหน้า "เรื่องที่เพิ่มหรือเปลี่ยนในระบบ เฉพาะที่เกี่ยวกับงานของคุณ" เรื่อง `changed` มีป้าย "วิธีทำงานเปลี่ยน" ปุ่มแสดงเมื่อ `canOpenPath` เป็นจริง และถ้าไม่มีเรื่องเลยใช้ `EmptyState` "ยังไม่มีเรื่องใหม่"
- Route `/whats-new` อยู่ใน `<ProtectedRoute />` ที่ไม่ระบุสิทธิ์ ผ่าน `lazyPage` และเพิ่มใน `PAGE_BY_PATH`
- ลิงก์ในเมนูอยู่เหนือกล่อง "ใช้งานไม่เป็น?" ใช้ `navLinkClass` และต้องเห็นบนมือถือด้วย (กล่องเดิมซ่อนบนมือถือ) เพิ่มใน `CommandPalette` ต่อจาก `NAV_HOME`

- [ ] **Step 5: รันให้ผ่าน**

Run (ใน `apps/web`): `npm run test && npm run lint && npm run build && npm run check:bundle`
Expected: PASS และ first-load ไม่เกิน 180 kB

- [ ] **Step 6: Commit**

```bash
git add apps/web
git commit -m "feat(web): announcement content, who sees what, and the what's new page"
```

---

### Task 3: แถบและกล่องประกาศ

**Files:**
- Create: `apps/web/src/api/endpoints/announcements.ts`, `apps/web/src/features/announcements/useAnnouncements.ts`, `AnnouncementArea.tsx`
- Modify: `apps/web/src/components/Modal.tsx`, `apps/web/src/layouts/AppLayout.tsx` (ระหว่าง `</header>` กับ `<main>`)
- Test: `apps/web/src/components/Modal.test.tsx`, `apps/web/src/features/announcements/AnnouncementArea.test.tsx`

**Interfaces:**
- Consumes: ทุกอย่างที่ Task 2 สร้าง และ endpoint จาก Task 1
- Produces:

```ts
export const announcementsApi: {
  state(): Promise<AnnouncementState>
  markRead(ids: string[]): Promise<void> // sends slices of 50
}
export function useAnnouncements(): {
  presentation: Presentation
  /** Marks as read; `snoozeRest` keeps the others away until the next load. */
  acknowledge(ids: string[], options?: { snoozeRest?: boolean }): void
}
// Modal gains: isDismissable?: boolean (default true)
// AnnouncementArea.tsx: export default function AnnouncementArea(): ReactNode
```

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน**

`Modal.test.tsx` (jsdom):

```tsx
it.each([
  [true, 1],
  [false, 0],
])('isDismissable=%s: Escape closes it %i times', (isDismissable, times) => {
  const onClose = vi.fn()
  render(<Modal isOpen onClose={onClose} title="ทดสอบ" isDismissable={isDismissable}>เนื้อหา</Modal>)
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(onClose).toHaveBeenCalledTimes(times)
  expect(screen.queryAllByLabelText('ปิด')).toHaveLength(times)
})

it('stays open on a backdrop tap when it is not dismissable', () => {
  const onClose = vi.fn()
  render(<Modal isOpen onClose={onClose} title="ทดสอบ" isDismissable={false}>เนื้อหา</Modal>)
  fireEvent.click(screen.getByRole('dialog').parentElement!)
  expect(onClose).not.toHaveBeenCalled()
})
```

`AnnouncementArea.test.tsx` mock `announcementsApi`, `useAuth` และ `ANNOUNCEMENTS` แล้ว render ใน `QueryClientProvider` + `MemoryRouter` ใช้ชื่อ test และผลที่ต้องได้ตามนี้:

| Test | ต้องได้ |
|---|---|
| `one news item: the bar opens the details, รับทราบ marks it read` | เห็นชื่อเรื่องและปุ่ม "ดู"; หลังกด "รับทราบ" `markRead` ได้ `[id]` และทั้งแถบกับกล่องหายไป |
| `several news items: ✕ marks all of them` | แถบเขียน "มีอะไรใหม่ 2 เรื่อง"; กด "ปิดประกาศ" แล้ว `markRead` ได้ทั้งสอง id |
| `a change opens by itself and has no ✕` | มี `dialog` โดยไม่ต้องกด เห็น "เดิม" และ "ตั้งแต่วันนี้" ไม่มีปุ่ม "ปิด" |
| `opening one item from the list marks only it and does not pop up again` | `markRead` ได้ id เดียว ไปหน้าปลายทาง และไม่มี `dialog` หลัง render ใหม่ |
| `refreshing every query after opening one item does not bring the dialog back` | หลังเปิดเรื่องเดียว เรียก `invalidateQueries()` แล้วยังไม่มี `dialog` |
| `an older API (404) shows nothing` | `state` ถูก reject แล้ว container ว่าง |
| `a failed save still hides the item` | `markRead` ถูก reject แล้วแถบยังหายไป ไม่มีข้อความ error |
| `hides the action the user may not open` | ผู้ใช้ไม่มีสิทธิ์หน้าปลายทาง ไม่เห็นปุ่มนั้น แต่เห็น "รับทราบ" |

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน**

Run (ใน `apps/web`): `npm run test -- Modal AnnouncementArea`
Expected: FAIL

- [ ] **Step 3: เพิ่ม `isDismissable` ใน `Modal`**

เมื่อเป็น `false` ให้ซ่อน ✕ และให้ Esc กับการแตะพื้นหลังไม่ทำอะไร ปุ่มใน `footer` เรียก `onClose` เองได้ ค่าเริ่มต้นทำงานเหมือนเดิมทุกอย่าง

- [ ] **Step 4: เขียน `useAnnouncements` และ `AnnouncementArea`**

- Query key `['announcements', user.id]`, `staleTime` และ `gcTime` เป็น `Infinity`, `retry: false` เก็บ `AnnouncementState & { isSnoozed: boolean }` ใน cache ไม่เก็บใน component เพราะ `AppLayout` อาจ mount ใหม่ตอนเปลี่ยนหน้า ส่วน login/logout ล้าง cache ให้อยู่แล้ว `queryFn` ต้องคงค่า `isSnoozed` เดิมจาก cache เพราะหน้าวัตถุดิบเรียก `invalidateQueries()` ทั้งหมดหลังบันทึก
- `acknowledge` อัปเดต cache ทันที แล้วจึงเรียก `markRead` โดยไม่แสดง error ถ้าไม่สำเร็จ
- แถบ: `role="status"`, `print:hidden`, หลายเรื่องใช้ข้อความ "มีอะไรใหม่ N เรื่อง"
- กล่องเรื่องเดียว: หัวกล่อง "มีอะไรใหม่" หรือ "วิธีทำงานเปลี่ยน อ่านก่อนเริ่มงาน" มีปุ่ม "รับทราบ" และปุ่ม `action`
- กล่องหลายเรื่อง: หัวกล่อง "มีอะไรใหม่ N เรื่อง" เรื่อง `changed` อยู่ในพื้นเหลืองด้านบน มีปุ่ม "รับทราบทั้งหมด" และกดแต่ละเรื่องที่มี `action` เพื่อไปหน้านั้นด้วย `snoozeRest: true`
- กล่องที่มี `changed` ใช้ `isDismissable={false}` ส่วนกล่องที่มีแต่ `new` กด ✕ นับเป็นรับทราบทุกเรื่องที่แสดง
- ใน `AppLayout` ใช้ `lazy(() => import(...).catch(() => ({ default: () => null })))` ใน `<Suspense fallback={null}>` เพื่อให้แท็บเก่าที่หาไฟล์ไม่เจอยังใช้งานได้

- [ ] **Step 5: รันให้ผ่าน**

Run (ใน `apps/web`): `npm run test && npm run lint && npm run build && npm run check:bundle`
Expected: PASS และ first-load ไม่เกิน 180 kB

- [ ] **Step 6: Commit**

```bash
git add apps/web
git commit -m "feat(web): show unread announcements as a bar, or a dialog when a way of working changed"
```

---

### Task 4: แถบเวอร์ชันใหม่ คู่มือ และตรวจบนจอจริง

**Files:**
- Create: `apps/web/src/features/announcements/newVersion.ts`, `useNewVersion.ts`
- Modify: `apps/web/src/features/announcements/AnnouncementArea.tsx`, `CLAUDE.md`, `apps/web/CLAUDE.md`, `docs/USER_GUIDE.md`, `docs/user-manual.html`, `apps/api/src/help/articles/general.articles.ts`
- Test: `apps/web/src/features/announcements/newVersion.test.ts`, เพิ่มใน `AnnouncementArea.test.tsx`

**Interfaces:**
- Consumes: `AnnouncementArea` จาก Task 3
- Produces:

```ts
export function findEntryScript(html: string): string | null
/** False when offline, on an error answer, or when the page has no built entry script (dev). */
export async function hasNewVersion(loadedScripts: string[], load: () => Promise<string>): Promise<boolean>
export function useNewVersion(): boolean
```

- [ ] **Step 1: เขียน test ที่ยังไม่ผ่าน**

```ts
const page = (hash: string) =>
  `<link rel="modulepreload" href="/assets/errors-x.js"><script type="module" crossorigin src="/assets/index-${hash}.js"></script>`

it('finds the entry script, not the preloaded ones', () => {
  expect(findEntryScript(page('B6'))).toBe('/assets/index-B6.js')
  expect(findEntryScript('<script type="module" src="/src/main.tsx"></script>')).toBeNull()
})

it.each([
  ['the same build', () => Promise.resolve(page('old')), false],
  ['another build', () => Promise.resolve(page('new')), true],
  ['an error page', () => Promise.resolve('<h1>502</h1>'), false],
  ['no connection', () => Promise.reject(new Error('offline')), false],
])('%s', async (_name, load, expected) => {
  expect(await hasNewVersion(['/assets/index-old.js'], load)).toBe(expected)
})
```

ใน `AnnouncementArea.test.tsx` mock `useNewVersion` เพิ่ม test `a new version replaces the announcement bar`: เห็น "ระบบมีเวอร์ชันใหม่" และ "โหลดใหม่" ไม่เห็นแถบประกาศ

- [ ] **Step 2: รันให้เห็นว่าไม่ผ่าน**

Run (ใน `apps/web`): `npm run test -- newVersion AnnouncementArea`
Expected: FAIL

- [ ] **Step 3: เขียนตัวตรวจและแถบ**

- `loadedScripts` คือ `pathname` ของ `script[type="module"][src]` ในหน้าปัจจุบัน โหลด `/index.html` ด้วย `cache: 'no-store'` และถือว่า response ที่ไม่ `ok` เป็น error
- `useNewVersion` ตรวจเมื่อ `visibilitychange` กลับมาเห็น และทุก 30 นาทีเฉพาะตอนแท็บเปิดอยู่ พอพบแล้วหยุดตรวจ และถอด listener กับ timer ตอน unmount
- แถบเขียน "ระบบมีเวอร์ชันใหม่" บรรทัดรอง "บันทึกงานที่ทำค้างไว้ก่อน" ปุ่ม "โหลดใหม่" เรียก `window.location.reload()` ไม่มี ✕ และใช้ `print:hidden` ส่วนกล่อง `changed` ที่เปิดอยู่ยังแสดงตามเดิม

- [ ] **Step 4: อัปเดตเอกสาร**

- `CLAUDE.md` หัวข้อ "Both apps": `A change users will notice adds an entry to apps/web/src/features/announcements/announcements.ts in the same pull request (kind 'changed' when an existing way of working changes); behind-the-scenes work does not. Never change an id that has reached prod.`
- `apps/web/CLAUDE.md` หัวข้อ Architecture: หนึ่งข้ออธิบาย `features/announcements/` และเหตุผลที่โหลดแยก
- `docs/USER_GUIDE.md` เพิ่ม "0.3 มีอะไรใหม่" หลัง 0.2 อธิบายแถบ กล่อง หน้าย้อนอ่าน และแถบเวอร์ชันใหม่ แล้วใส่เนื้อหาเดียวกันใน `docs/user-manual.html` ทั้งภาษาไทยและอังกฤษ
- บทความช่วยเหลือ `whats-new` ใน `general.articles.ts`: `path: '/whats-new'` ไม่มี `permissions`

- [ ] **Step 5: รันทุกชุดทดสอบ**

Run (ที่ root): `npm run lint && npm run test --workspace apps/api && npm run test:integration --workspace apps/api && npm run test --workspace apps/web && npm run build:api && npm run build:web && npm run check:bundle --workspace apps/web`
Expected: PASS ทั้งหมด

- [ ] **Step 6: ตรวจบนจอจริง**

เปิด dev server ต่อฐาน `test` ด้วยบัญชีทดสอบ ที่ความกว้าง 390 และ 1280 px:

1. แถบเรื่องเดียว → ดู → รับทราบ → โหลดใหม่ แล้วไม่ขึ้นอีก
2. เพิ่มประกาศ `changed` และ `new` ชั่วคราวในไฟล์ แล้วเทียบกล่องรวมกับ mockup จากนั้นเอาออก
3. หน้า "มีอะไรใหม่" เปิดได้จากเมนูมือถือ เมนูซ้าย และช่องค้นหา
4. `npm run preview` ของ build หนึ่ง แล้ว build ใหม่หลังแก้ข้อความหนึ่งจุด กลับมาที่แท็บเดิมแล้วเห็นแถบเวอร์ชันใหม่

ตรวจว่า `git diff` ไม่มีประกาศชั่วคราวเหลืออยู่

- [ ] **Step 7: Commit**

```bash
git add CLAUDE.md apps docs/USER_GUIDE.md docs/user-manual.html
git commit -m "feat(web): tell open tabs about a new version, and document announcements"
```

## หลังทำครบ

ขึ้น API บน Render และเว็บบน Vercel ก่อนหรือหลังก็ได้ เพราะเว็บใหม่กับ API เก่าจะแค่ยังไม่ขึ้นประกาศ การ push, เปิด PR และ deploy ต้องได้รับคำสั่งจากผู้ใช้ก่อน
