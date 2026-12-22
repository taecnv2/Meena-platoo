import { ConflictException, HttpStatus } from '@nestjs/common';
import { Types } from 'mongoose';
import { IngredientsService } from '../../src/ingredients/ingredients.service';
import { PurchasingService } from '../../src/purchasing/purchasing.service';
import { PurchaseOrder } from '../../src/purchasing/schemas/purchase-order.schema';
import { RequisitionsService } from '../../src/requisitions/requisitions.service';
import { Requisition } from '../../src/requisitions/schemas/requisition.schema';
import { WasteService } from '../../src/waste/waste.service';
import { Waste } from '../../src/waste/schemas/waste.schema';
import {
  countMovements,
  createStock,
  nextCode,
  stockOf,
  type StockFixture,
} from './fixtures';
import { createTestApp, type TestApp } from './test-app';

/** How many calls went through; every loser must be told someone else was faster. */
function winners(results: Array<PromiseSettledResult<unknown>>): number {
  for (const result of results) {
    if (result.status === 'rejected') {
      expect(result.reason).toBeInstanceOf(ConflictException);
    }
  }
  return results.filter((result) => result.status === 'fulfilled').length;
}

describe('two people acting on the same document at once', () => {
  /**
   * Holds the next two reads of a document until both are done. Without this, a slow machine lets one
   * person finish before the other has started, and nothing happens at once.
   */
  function bothReadFirst(name: string): void {
    const model = testApp.connection.model(name) as unknown as {
      findById: (id: string) => Promise<unknown>;
    };
    const read = model.findById.bind(model);
    let reads = 0;
    let release = () => {};
    const bothRead = new Promise<void>((resolve) => (release = resolve));
    const spy = jest.spyOn(model, 'findById').mockImplementation(async (id) => {
      const document = await read(id);
      reads += 1;
      if (reads === 2) {
        spy.mockRestore();
        release();
      }
      await bothRead;
      return document;
    });
  }

  let testApp: TestApp;
  let stock: StockFixture;

  beforeAll(async () => {
    testApp = await createTestApp();
  });
  afterAll(() => testApp.close());
  beforeEach(async () => {
    stock = await createStock(testApp, 10);
  });
  afterEach(() => jest.restoreAllMocks());

  const createWaste = () =>
    testApp.connection.model<Waste>(Waste.name).create({
      code: nextCode('WS'),
      zoneId: stock.warehouseId,
      ingredientId: stock.ingredientId,
      quantity: 3,
      unit: stock.unitCode,
      reason: 'EXPIRED',
      unitCost: 20,
      reportedBy: stock.userId,
    });
  const createRequisition = () =>
    testApp.connection.model<Requisition>(Requisition.name).create({
      code: nextCode('REQ'),
      fromZoneId: stock.warehouseId,
      toZoneId: stock.kitchenId,
      status: 'APPROVED',
      requestedBy: stock.userId,
      items: [
        {
          ingredientId: stock.ingredientId,
          requestedQuantity: 4,
          approvedQuantity: 4,
          fulfilledQuantity: 0,
          unit: stock.unitCode,
          unitCost: 20,
        },
      ],
    });
  const createOrder = (orderedQuantity = 5) =>
    testApp.connection.model<PurchaseOrder>(PurchaseOrder.name).create({
      code: nextCode('PO'),
      supplierId: new Types.ObjectId(),
      status: 'APPROVED',
      deliveryZoneId: stock.warehouseId,
      createdBy: stock.userId,
      items: [
        {
          ingredientId: stock.ingredientId,
          orderedQuantity,
          receivedQuantity: 0,
          unit: stock.unitCode,
          unitCost: 20,
        },
      ],
    });
  const inWarehouse = () =>
    stockOf(testApp, stock.ingredientId, stock.warehouseId);

  describe('waste', () => {
    it('deducts stock once when approved twice', async () => {
      const waste = await createWaste();
      const service = testApp.app.get(WasteService);
      bothReadFirst(Waste.name);
      const results = await Promise.allSettled(
        [1, 2].map(() => service.approve(waste.id, stock.userId)),
      );
      expect(winners(results)).toBe(1);
      expect(await inWarehouse()).toBe(7);
      expect(await countMovements(testApp, stock.ingredientId, 'WASTE')).toBe(
        1,
      );
    });

    it('never ends up rejected with its stock deducted', async () => {
      for (let round = 0; round < 5; round += 1) {
        const before = await inWarehouse();
        const waste = await createWaste();
        const service = testApp.app.get(WasteService);
        const id = waste.id;
        bothReadFirst(Waste.name);
        const results = await Promise.allSettled([
          service.approve(id, stock.userId),
          service.reject(id, { rejectionReason: 'ไม่จริง' }, stock.userId),
        ]);
        expect(winners(results)).toBe(1);
        const { status } = await service.findById(id);
        const deducted = before - (await inWarehouse());
        expect({ status, deducted }).toEqual(
          status === 'APPROVED'
            ? { status, deducted: 3 }
            : { status: 'REJECTED', deducted: 0 },
        );
        if (status === 'APPROVED') {
          stock = await createStock(testApp, 10);
        }
      }
    });

    it('leaves stock alone when the status cannot be saved', async () => {
      const waste = await createWaste();
      jest
        .spyOn(testApp.connection.model(Waste.name).prototype, 'save')
        .mockRejectedValue(new Error('disk full'));
      await expect(
        testApp.app.get(WasteService).approve(waste.id, stock.userId),
      ).rejects.toThrow('disk full');
      expect(await inWarehouse()).toBe(10);
      expect(await countMovements(testApp, stock.ingredientId, 'WASTE')).toBe(
        0,
      );
    });
  });

  describe('requisition', () => {
    const handOver = (id: string, quantities = [4]) =>
      testApp.app.get(RequisitionsService).fulfill(
        id,
        {
          items: quantities.map((quantity) => ({
            ingredientId: stock.ingredientId,
            quantity,
          })),
        },
        stock.userId,
      );

    it('hands the goods over once when fulfilled twice', async () => {
      const requisition = await createRequisition();
      const id = requisition.id;
      bothReadFirst(Requisition.name);
      const results = await Promise.allSettled([handOver(id), handOver(id)]);
      expect(winners(results)).toBe(1);
      expect(await inWarehouse()).toBe(6);
      expect(await stockOf(testApp, stock.ingredientId, stock.kitchenId)).toBe(
        4,
      );
    });

    it('hands a part over once when it is sent twice at once', async () => {
      const requisition = await createRequisition();
      const id = requisition.id;
      bothReadFirst(Requisition.name);
      const results = await Promise.allSettled([
        handOver(id, [1]),
        handOver(id, [1]),
      ]);
      expect(winners(results)).toBe(1);
      expect(await inWarehouse()).toBe(9);
    });

    it('refuses the same item listed twice beyond what was approved', async () => {
      const requisition = await createRequisition();
      await expect(handOver(requisition.id, [3, 3])).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
      });
      expect(await inWarehouse()).toBe(10);
    });

    it('refuses to reverse when more was handed over meanwhile', async () => {
      const requisition = await createRequisition();
      const id = requisition.id;
      await handOver(id, [1]);
      const ingredients = testApp.app.get(IngredientsService);
      const lookUp = ingredients.findManyWithUnit.bind(ingredients);
      // The reversal has read the requisition by now, and is checking the item's unit.
      jest
        .spyOn(ingredients, 'findManyWithUnit')
        .mockImplementationOnce(async (ids) => {
          await handOver(id, [2]);
          return lookUp(ids);
        });
      await expect(
        testApp.app
          .get(RequisitionsService)
          .reverse(id, { reason: 'กดผิด' }, stock.userId),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(await stockOf(testApp, stock.ingredientId, stock.kitchenId)).toBe(
        3,
      );
    });

    it('leaves stock alone when the requisition cannot be saved', async () => {
      const requisition = await createRequisition();
      jest
        .spyOn(testApp.connection.model(Requisition.name).prototype, 'save')
        .mockRejectedValue(new Error('disk full'));
      await expect(handOver(requisition.id)).rejects.toThrow('disk full');
      expect(await inWarehouse()).toBe(10);
    });
  });

  describe('purchase order', () => {
    const receive = (id: string, quantity?: number) =>
      testApp.app
        .get(PurchasingService)
        .receive(
          id,
          { items: [{ ingredientId: stock.ingredientId, quantity }] },
          stock.userId,
        );

    it('takes the delivery in once when received twice', async () => {
      const order = await createOrder();
      const id = order.id;
      bothReadFirst(PurchaseOrder.name);
      const results = await Promise.allSettled([receive(id), receive(id)]);
      expect(winners(results)).toBe(1);
      expect(await inWarehouse()).toBe(15);
      expect(
        await testApp.app.get(PurchasingService).findById(id),
      ).toMatchObject({ status: 'RECEIVED', items: [{ receivedQuantity: 5 }] });
    });

    it('takes a part in once when it is sent twice at once', async () => {
      const order = await createOrder();
      const id = order.id;
      bothReadFirst(PurchaseOrder.name);
      const results = await Promise.allSettled([
        receive(id, 2),
        receive(id, 2),
      ]);
      expect(winners(results)).toBe(1);
      expect(await inWarehouse()).toBe(12);
    });

    it.each([0.66667, 0.33333])(
      'can receive all of an order for %s',
      async (ordered) => {
        const order = await createOrder(ordered);
        await expect(receive(order.id)).resolves.toMatchObject({
          status: 'RECEIVED',
        });
      },
    );

    it('leaves stock alone when the order cannot be saved', async () => {
      const order = await createOrder();
      jest
        .spyOn(testApp.connection.model(PurchaseOrder.name).prototype, 'save')
        .mockRejectedValue(new Error('disk full'));
      await expect(receive(order.id)).rejects.toThrow('disk full');
      expect(await inWarehouse()).toBe(10);
    });
  });
});
