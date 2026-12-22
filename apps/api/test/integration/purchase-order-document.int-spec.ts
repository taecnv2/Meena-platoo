import { Types } from 'mongoose';
import {
  PurchaseOrder,
  type PurchaseOrderStatus,
} from '../../src/purchasing/schemas/purchase-order.schema';
import { Supplier } from '../../src/suppliers/schemas/supplier.schema';
import { createStock, nextCode, type StockFixture } from './fixtures';
import { createTestApp, createUser, login, type TestApp } from './test-app';

describe('the purchase order as a PDF for the supplier', () => {
  let testApp: TestApp;
  let stock: StockFixture;
  let buyer: string;
  let reader: string;

  beforeAll(async () => {
    testApp = await createTestApp();
    stock = await createStock(testApp, 0);
    await createUser(testApp, {
      username: 'buyer',
      permissions: ['purchasing.read', 'purchasing.create'],
    });
    await createUser(testApp, {
      username: 'reader',
      permissions: ['purchasing.read'],
    });
    buyer = await login(testApp, 'buyer');
    reader = await login(testApp, 'reader');
  });
  afterAll(() => testApp.close());

  const createOrder = async (status: PurchaseOrderStatus) => {
    const supplier = await testApp.connection
      .model<Supplier>(Supplier.name)
      .create({ code: nextCode('SUP'), name: 'ปลาสดแม่กลอง' });
    return testApp.connection.model<PurchaseOrder>(PurchaseOrder.name).create({
      code: nextCode('PO'),
      supplierId: supplier._id,
      status,
      items: [
        {
          ingredientId: stock.ingredientId,
          orderedQuantity: 10,
          unit: stock.unitCode,
          unitCost: 120,
        },
      ],
      deliveryZoneId: stock.warehouseId,
      createdBy: new Types.ObjectId(),
      expectedOn: '2026-12-25',
    });
  };
  const download = (id: Types.ObjectId | string, token: string) =>
    testApp
      .http()
      .get(`/api/purchasing/${id.toString()}/document`)
      .set('Authorization', `Bearer ${token}`);

  it('is named after the order', async () => {
    const order = await createOrder('APPROVED');
    const response = await download(order._id, buyer).expect(200);
    expect(response.headers['content-type']).toBe('application/pdf');
    expect(response.headers['content-disposition']).toContain(
      `${order.code}.pdf`,
    );
    expect((response.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it.each(['DRAFT', 'PENDING', 'REJECTED', 'CANCELLED'] as const)(
    'is refused while the order is %s',
    async (status) => {
      const order = await createOrder(status);
      await download(order._id, buyer).expect(400);
    },
  );

  it('needs the right to order, not only to look', async () => {
    const order = await createOrder('APPROVED');
    await download(order._id, reader).expect(403);
  });

  it('says so when there is no such order', async () => {
    await download(new Types.ObjectId(), buyer).expect(404);
  });
});
