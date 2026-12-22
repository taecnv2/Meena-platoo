import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { ProductionBatch } from '../production/schemas/production-batch.schema';
import { PurchaseOrder } from '../purchasing/schemas/purchase-order.schema';
import { Requisition } from '../requisitions/schemas/requisition.schema';
import { SalesDay } from '../sales/schemas/sales-day.schema';
import { StockCount } from '../stock-counts/schemas/stock-count.schema';
import { Transfer } from '../transfers/schemas/transfer.schema';
import { Waste } from '../waste/schemas/waste.schema';
import { MovementReferencesService } from './movement-references.service';

describe('MovementReferencesService', () => {
  const orderId = new Types.ObjectId();
  const dayId = new Types.ObjectId();
  const requisitionId = new Types.ObjectId();
  const fulfilledId = new Types.ObjectId();
  const directId = new Types.ObjectId();
  let service: MovementReferencesService;
  let models: Map<string, { find: jest.Mock }>;

  beforeEach(async () => {
    const rows: Record<string, unknown[]> = {
      [PurchaseOrder.name]: [{ _id: orderId, code: 'PO-2026-0001' }],
      [SalesDay.name]: [{ _id: dayId, date: '2026-12-21' }],
      [Transfer.name]: [{ _id: fulfilledId, requisitionId }],
      [Requisition.name]: [{ _id: requisitionId, code: 'REQ-2026-0007' }],
      [StockCount.name]: [],
      [Waste.name]: [],
      [ProductionBatch.name]: [],
    };
    models = new Map(
      Object.entries(rows).map(([name, found]) => [
        name,
        {
          find: jest.fn(() => ({
            select: () => ({ lean: () => Promise.resolve(found) }),
          })),
        },
      ]),
    );
    const module = await Test.createTestingModule({
      providers: [
        MovementReferencesService,
        ...[...models].map(([name, useValue]) => ({
          provide: getModelToken(name),
          useValue,
        })),
      ],
    }).compile();
    service = module.get(MovementReferencesService);
  });

  it('names the document behind each movement', async () => {
    const result = await service.attach([
      { referenceType: 'PURCHASE_ORDER', referenceId: orderId },
      { referenceType: 'SALES', referenceId: dayId },
      { referenceType: 'TRANSFER', referenceId: fulfilledId },
    ]);
    expect(result.map((row) => row.document)).toEqual([
      { type: 'PURCHASE_ORDER', id: orderId.toString(), code: 'PO-2026-0001' },
      { type: 'SALES', id: dayId.toString(), code: '2026-12-21' },
      {
        type: 'REQUISITION',
        id: requisitionId.toString(),
        code: 'REQ-2026-0007',
      },
    ]);
  });

  it('leaves manual entries and direct transfers without a document', async () => {
    const result = await service.attach([
      { referenceType: 'STOCK_OUT', referenceId: null },
      { referenceType: 'TRANSFER', referenceId: directId },
    ]);
    expect(result.map((row) => row.document)).toEqual([null, null]);
  });

  it('asks once per kind of document, and not for kinds that are absent', async () => {
    await service.attach([
      { referenceType: 'PURCHASE_ORDER', referenceId: orderId },
      { referenceType: 'PURCHASE_ORDER', referenceId: orderId },
    ]);
    expect(models.get(PurchaseOrder.name)!.find).toHaveBeenCalledTimes(1);
    expect(models.get(Waste.name)!.find).not.toHaveBeenCalled();
  });
});
