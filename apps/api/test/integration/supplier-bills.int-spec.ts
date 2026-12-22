import { Types } from 'mongoose';
import {
  addDays,
  businessDate,
} from '../../src/common/utils/business-date.util';
import type { HomeInsight } from '../../src/insights/home-insight.service';
import { Notification } from '../../src/notifications/schemas/notification.schema';
import { DailyDigestService } from '../../src/procurement/daily-digest.service';
import type { UnbilledDelivery } from '../../src/supplier-bills/bill-figures.util';
import type { SupplierBill } from '../../src/supplier-bills/schemas/supplier-bill.schema';
import type {
  BillsSummary,
  SupplierBillDetail,
} from '../../src/supplier-bills/supplier-bills.service';
import { Supplier } from '../../src/suppliers/schemas/supplier.schema';
import { nextCode } from './fixtures';
import { createTestApp, createUser, login, type TestApp } from './test-app';

type Bill = SupplierBill & { _id: string };

describe('supplier bills', () => {
  let testApp: TestApp;
  let owner: string;
  let buyer: string;
  let ownerId: string;
  let supplierId: string;
  let otherId: string;
  const today = businessDate();

  const addSupplier = async (creditDays: number | null) =>
    (
      await testApp.connection.model<Supplier>(Supplier.name).create({
        code: nextCode('SP'),
        name: nextCode('ร้าน'),
        creditDays,
      })
    )._id.toString();
  const receive = async (
    totalCost: number,
    invoiceNo: string | null = null,
    from = supplierId,
  ) => {
    const { insertedId } = await testApp.connection
      .collection('stockMovements')
      .insertOne({
        ingredientId: new Types.ObjectId(),
        zoneId: new Types.ObjectId(),
        movementType: 'STOCK_IN',
        referenceType: 'STOCK_IN',
        quantity: 1,
        unit: 'KG',
        totalCost,
        supplierId: new Types.ObjectId(from),
        invoiceNo,
        createdAt: new Date(),
      });
    return insertedId.toString();
  };
  const call = async <T>(
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
    token = owner,
  ): Promise<{ status: number; data: T; message: string }> => {
    const response = await testApp
      .http()
      [method](`/api/supplier-bills${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
    const { data, message } = response.body as { data: T; message: string };
    return { status: response.status, data, message };
  };
  const bill = (patch: object = {}) => ({
    supplierId,
    billedOn: today,
    dueOn: addDays(today, 30),
    amount: 1000,
    receiptIds: [],
    ...patch,
  });
  const create = async (patch: object = {}) =>
    (await call<Bill>('post', '', bill(patch))).data;
  const pay = (bills: object[], token = owner) =>
    call<Bill[]>(
      'post',
      '/payments',
      { paidOn: today, method: 'TRANSFER', bills },
      token,
    );

  beforeAll(async () => {
    testApp = await createTestApp();
    ownerId = await createUser(testApp, {
      username: 'billowner',
      permissions: [
        'purchasing.read',
        'purchasing.create',
        'purchasing.approve',
      ],
    });
    await createUser(testApp, {
      username: 'billbuyer',
      permissions: ['purchasing.read', 'purchasing.create'],
    });
    owner = await login(testApp, 'billowner');
    buyer = await login(testApp, 'billbuyer');
  });
  beforeEach(async () => {
    await testApp.connection.collection('supplierBills').deleteMany({});
    supplierId = await addSupplier(30);
    otherId = await addSupplier(null);
  });
  afterAll(() => testApp.close());

  it('offers received goods until a bill covers them, and again once it is cancelled', async () => {
    const a = await receive(400, 'INV-1');
    const b = await receive(100.5, 'INV-1');
    await receive(70, null, otherId);
    const unbilled = async (query = '') =>
      (await call<UnbilledDelivery[]>('get', `/unbilled${query}`)).data.filter(
        (row) => [supplierId, otherId].includes(row.supplierId),
      );

    // The other supplier is paid on delivery: only shown when asked for.
    expect(await unbilled()).toMatchObject([
      { invoiceNo: 'INV-1', receiptIds: [a, b], amount: 500.5 },
    ]);
    expect(await unbilled(`?supplierId=${otherId}`)).toHaveLength(1);

    const created = await create({ receiptIds: [a, b], invoiceNo: 'INV-1' });
    expect(created).toMatchObject({
      receivedAmount: 500.5,
      outstanding: 1000,
      status: 'OPEN',
    });
    expect(await unbilled()).toEqual([]);

    const again = await call('post', '', bill({ receiptIds: [a] }));
    expect(again.status).toBe(409);
    expect(again.message).toContain('อยู่ในบิลอื่นแล้ว');

    await call('patch', `/${created._id}/cancel`, { reason: 'พิมพ์ผิด' });
    expect(await unbilled()).toHaveLength(1);
    const detail = await call<SupplierBillDetail>('get', `/${created._id}`);
    expect(detail.data.receipts).toHaveLength(2);
  });

  it('lets only one of two bills saved at once take the same goods', async () => {
    const receipt = await receive(100);
    const results = await Promise.all([
      call('post', '', bill({ receiptIds: [receipt] })),
      call('post', '', bill({ receiptIds: [receipt] })),
    ]);
    expect(results.map((row) => row.status).sort()).toEqual([201, 409]);
  });

  it('keeps many bills without goods apart', async () => {
    const codes = [(await create()).code, (await create()).code];
    expect(new Set(codes).size).toBe(2);
  });

  it('refuses goods from someone else, a repeated bill number and impossible dates', async () => {
    const foreign = await receive(50, null, otherId);
    const status = async (patch: object) =>
      (await call('post', '', bill(patch))).status;
    expect(await status({ receiptIds: [foreign] })).toBe(400);
    expect(await status({ billedOn: addDays(today, 1) })).toBe(400);
    expect(await status({ dueOn: addDays(today, -1) })).toBe(400);
    expect(await status({ invoiceNo: 'A-1' })).toBe(201);
    expect(await status({ invoiceNo: ' A-1 ' })).toBe(409);
    // Another supplier may well use the same number.
    expect(await status({ invoiceNo: 'A-1', supplierId: otherId })).toBe(201);
  });

  it('pays in part, then the rest after a credit note', async () => {
    const { _id } = await create();
    expect((await pay([{ billId: _id, amount: 600 }])).data[0]).toMatchObject({
      outstanding: 400,
      status: 'OPEN',
    });
    const credited = await call<Bill>('post', `/${_id}/credit-notes`, {
      issuedOn: today,
      amount: 100,
      reason: 'ของเสีย',
    });
    expect(credited.data.outstanding).toBe(300);
    expect((await pay([{ billId: _id, amount: 300.01 }])).status).toBe(409);
    const [paid] = (await pay([{ billId: _id, amount: 300 }])).data;
    expect(paid).toMatchObject({ outstanding: 0, status: 'PAID' });

    // Undoing the last payment opens it again; it cannot be undone twice.
    const undo = `/${_id}/payments/${String(paid.payments[1]._id)}/cancel`;
    const reopened = await call<Bill>('patch', undo, { reason: 'ผิดใบ' });
    expect(reopened.data).toMatchObject({ outstanding: 300, status: 'OPEN' });
    expect((await call('patch', undo, { reason: 'ซ้ำ' })).status).toBe(400);
    expect(
      (await call('patch', `/${_id}/cancel`, { reason: 'x' })).status,
    ).toBe(400);
  });

  it('pays several bills of one supplier together, or none of them', async () => {
    const [a, b] = [await create(), await create({ amount: 200 })];
    const foreign = await create({ supplierId: otherId });
    const tooMuch = await pay([
      { billId: a._id, amount: 1000 },
      { billId: b._id, amount: 201 },
    ]);
    expect(tooMuch.status).toBe(409);
    const mixed = await pay([
      { billId: a._id, amount: 1000 },
      { billId: foreign._id, amount: 1000 },
    ]);
    expect(mixed.status).toBe(400);
    const summary = await call<BillsSummary>('get', '/summary');
    expect(summary.data).toMatchObject({
      open: { count: 3, amount: 2200 },
      paidThisMonth: 0,
    });

    await pay([
      { billId: a._id, amount: 1000 },
      { billId: b._id, amount: 200 },
    ]);
    expect((await call<BillsSummary>('get', '/summary')).data).toMatchObject({
      open: { count: 1, amount: 1000 },
      paidThisMonth: 1200,
    });
  });

  it('never pays a bill twice when two people press at once', async () => {
    const { _id } = await create();
    const results = await Promise.all([
      pay([{ billId: _id, amount: 1000 }]),
      pay([{ billId: _id, amount: 1000 }]),
    ]);
    expect(results.filter((row) => row.status === 201)).toHaveLength(1);
    const { data } = await call<SupplierBillDetail>('get', `/${_id}`);
    expect(data.bill.payments).toHaveLength(1);
  });

  it('leaves payments and credit notes to whoever approves orders', async () => {
    const { _id } = await create();
    expect((await pay([{ billId: _id, amount: 1 }], buyer)).status).toBe(403);
    expect(
      (
        await call(
          'post',
          `/${_id}/credit-notes`,
          { issuedOn: today, amount: 1, reason: 'x' },
          buyer,
        )
      ).status,
    ).toBe(403);
    const paid = { paidOn: today, method: 'CASH' };
    expect((await call('post', '', bill({ paid }), buyer)).status).toBe(403);
    expect((await call('post', '', bill(), buyer)).status).toBe(201);
    expect((await call<Bill>('post', '', bill({ paid }))).data).toMatchObject({
      status: 'PAID',
      outstanding: 0,
    });
  });

  it('will not lower a bill below what was already paid', async () => {
    const { _id } = await create();
    await pay([{ billId: _id, amount: 600 }]);
    const change = (amount: number) =>
      call<Bill>('patch', `/${_id}`, {
        billedOn: today,
        dueOn: today,
        amount,
      });
    expect((await change(599)).status).toBe(400);
    expect((await change(700)).data).toMatchObject({
      outstanding: 100,
      dueOn: today,
    });
  });

  it('reminds those who pay, on the home page and in the morning', async () => {
    const old = addDays(today, -40);
    await create({ billedOn: old, dueOn: addDays(today, -7) });
    await create({ dueOn: addDays(today, 5), amount: 50 });
    await create({ dueOn: addDays(today, 60) });

    const home = async (token: string) =>
      (
        (
          await testApp
            .http()
            .get('/api/insights/home')
            .set('Authorization', `Bearer ${token}`)
            .expect(200)
        ).body as { data: HomeInsight }
      ).data.bills;
    expect(await home(owner)).toEqual({
      overdue: { count: 1, amount: 1000 },
      dueSoon: { count: 1, amount: 50 },
    });
    expect(await home(buyer)).toBeNull();
    expect((await call<Bill[]>('get', '?view=OVERDUE')).data).toHaveLength(1);

    await testApp.app
      .get(DailyDigestService)
      .run(new Date(`${today}T08:00:00+07:00`));
    const notices = await testApp.connection
      .model<Notification>(Notification.name)
      .find({ type: 'BILL_DUE' })
      .lean();
    expect(notices).toHaveLength(1);
    expect(notices[0].userId.toString()).toBe(ownerId);
    expect(notices[0].title).toBe('มีบิลเลยกำหนดจ่าย 1 ใบ');
    expect(notices[0].message).toContain('รวม 1,000 บาท');
  });
});
