import { withBatchLookups } from '../../test/support/batch-lookups';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { IngredientsService } from '../ingredients/ingredients.service';
import { InventoryService } from '../inventory/inventory.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CountRoundsService } from './count-rounds.service';
import { StockCount } from './schemas/stock-count.schema';
import { StockCountsService } from './stock-counts.service';

describe('StockCountsService', () => {
  const zoneId = new Types.ObjectId();
  const counterId = new Types.ObjectId();
  const approverId = new Types.ObjectId().toString();
  const shortId = new Types.ObjectId();
  const exactId = new Types.ObjectId();

  let service: StockCountsService;
  let model: Record<string, jest.Mock>;
  let inventoryService: Record<string, jest.Mock>;
  let notificationsService: Record<string, jest.Mock>;
  let count: Record<string, unknown>;

  const query = (result: unknown) => ({
    lean: jest.fn().mockResolvedValue(result),
    then: (resolve: (value: unknown) => void) => resolve(result),
  });

  beforeEach(async () => {
    count = {
      _id: new Types.ObjectId(),
      code: 'SC-1',
      zoneId,
      status: 'PENDING_APPROVAL',
      countedBy: counterId,
      items: [
        { ingredientId: shortId, difference: -2, unit: 'kg' },
        { ingredientId: exactId, difference: 0, unit: 'kg' },
      ],
    };
    model = {
      findById: jest.fn(() => query(count)),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      findOneAndUpdate: jest.fn(() => query(count)),
    };
    inventoryService = {
      withTransaction: jest.fn((fn: (session: object) => unknown) => fn({})),
      decrement: jest.fn(),
      increment: jest.fn(),
      findBalances: jest
        .fn()
        .mockResolvedValue([{ ingredientId: shortId, quantity: 7 }]),
    };
    notificationsService = {
      create: jest.fn(),
      notifyByPermission: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StockCountsService,
        { provide: getModelToken(StockCount.name), useValue: model },
        { provide: InventoryService, useValue: inventoryService },
        {
          provide: IngredientsService,
          useValue: withBatchLookups({
            findByIdWithUnit: jest.fn().mockResolvedValue({ defaultCost: 30 }),
          }),
        },
        { provide: AuditLogsService, useValue: { log: jest.fn() } },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: CountRoundsService, useValue: {} },
      ],
    }).compile();
    service = module.get(StockCountsService);
  });

  it('adjusts only the items that differ and tells the counter', async () => {
    await service.approve('id', approverId);

    expect(inventoryService.decrement).toHaveBeenCalledTimes(1);
    expect(inventoryService.decrement).toHaveBeenCalledWith(
      expect.objectContaining({ quantity: 2 }),
      expect.anything(),
    );
    expect(inventoryService.increment).not.toHaveBeenCalled();
    expect(notificationsService.create).toHaveBeenCalledWith(
      expect.objectContaining({ userId: counterId.toString() }),
    );
  });

  it('moves no stock when someone else handled the count first', async () => {
    model.updateOne.mockResolvedValueOnce({ modifiedCount: 0 });

    await expect(service.approve('id', approverId)).rejects.toThrow(
      'ถูกจัดการไปแล้ว',
    );
    expect(inventoryService.decrement).not.toHaveBeenCalled();
  });

  it('sends a count back with the reason and without touching stock', async () => {
    await service.reject(
      'id',
      { reason: 'นับใหม่', recount: true },
      approverId,
    );

    expect(model.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'id', status: 'PENDING_APPROVAL' },
      {
        $set: expect.objectContaining({
          status: 'RECOUNT_REQUESTED',
          rejectionReason: 'นับใหม่',
        }) as unknown,
      },
      expect.anything(),
    );
    expect(inventoryService.withTransaction).not.toHaveBeenCalled();
  });

  it('lists the whole zone, or only the differing items of a recount, without quantities', async () => {
    await expect(service.getSheet(zoneId.toString())).resolves.toEqual({
      ingredientIds: [shortId.toString()],
    });
    await expect(service.getSheet(zoneId.toString(), 'id')).resolves.toEqual({
      ingredientIds: [shortId.toString()],
    });
    expect(inventoryService.findBalances).toHaveBeenCalledTimes(1);
  });
});
