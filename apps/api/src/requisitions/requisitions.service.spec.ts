import { withBatchLookups } from '../../test/support/batch-lookups';
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { IngredientsService } from '../ingredients/ingredients.service';
import { InventoryService } from '../inventory/inventory.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TransfersService } from '../transfers/transfers.service';
import { ZonesService } from '../zones/zones.service';
import { RequisitionsService } from './requisitions.service';
import { Requisition } from './schemas/requisition.schema';

describe('RequisitionsService', () => {
  let service: RequisitionsService;
  let requisitionModel: {
    create: jest.Mock;
    findById: jest.Mock;
    countDocuments: jest.Mock;
    updateOne: jest.Mock;
  };
  let ingredientsService: {
    findByIdWithUnit: jest.Mock;
    resolveQuantity: jest.Mock;
  };
  let transfersService: { executeTransfer: jest.Mock };
  let zonesService: {
    getWarehouseZoneId: jest.Mock;
    isStockSource: jest.Mock;
    findById: jest.Mock;
  };
  let auditLogsService: { log: jest.Mock };
  let inventoryService: { getUsableQuantities: jest.Mock };
  let notificationsService: {
    create: jest.Mock;
    notifyByPermission: jest.Mock;
  };

  const warehouseZoneId = new Types.ObjectId().toString();
  const toZoneId = new Types.ObjectId().toString();
  const ingredientId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId().toString();

  function buildRequisitionDoc(overrides: Record<string, unknown> = {}) {
    const doc: Record<string, unknown> & {
      save: jest.Mock;
      toObject: jest.Mock;
    } = {
      _id: new Types.ObjectId(),
      code: 'REQ-2026-0001',
      fromZoneId: new Types.ObjectId(warehouseZoneId),
      toZoneId: new Types.ObjectId(toZoneId),
      status: 'PENDING',
      items: [
        {
          ingredientId: new Types.ObjectId(ingredientId),
          requestedQuantity: 10,
          approvedQuantity: 0,
          fulfilledQuantity: 0,
          unit: 'kg',
          unitCost: 30,
        },
      ],
      requestedBy: new Types.ObjectId(userId),
      save: jest.fn().mockResolvedValue(undefined),
      toObject: jest.fn(),
      ...overrides,
    };
    doc.toObject.mockImplementation(() => ({ ...doc }));
    return doc;
  }

  beforeEach(async () => {
    requisitionModel = {
      create: jest.fn(),
      findById: jest.fn(),
      countDocuments: jest.fn().mockResolvedValue(0),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    ingredientsService = {
      findByIdWithUnit: jest.fn().mockResolvedValue({
        _id: ingredientId,
        name: 'ปลาทู',
        defaultCost: 30,
        baseUnitId: { code: 'kg', name: 'กิโลกรัม' },
      }),
      // Unit-less calls resolve to the base unit 1:1, like IngredientsService.resolveQuantity.
      resolveQuantity: jest
        .fn()
        .mockImplementation(async (id: string, quantity: number) => {
          const ingredient = (await ingredientsService.findByIdWithUnit(
            id,
          )) as {
            baseUnitId: { code: string };
          };
          return {
            ingredient,
            baseQuantity: quantity,
            baseUnit: ingredient.baseUnitId.code,
            factor: 1,
            inputQuantity: quantity,
            inputUnit: ingredient.baseUnitId.code,
          };
        }),
    };
    transfersService = {
      executeTransfer: jest.fn().mockResolvedValue(undefined),
    };
    zonesService = {
      getWarehouseZoneId: jest.fn().mockResolvedValue(warehouseZoneId),
      isStockSource: jest
        .fn()
        .mockImplementation((id: string) =>
          Promise.resolve(id === warehouseZoneId),
        ),
      findById: jest.fn().mockResolvedValue({ name: 'Front of House' }),
    };
    inventoryService = {
      getUsableQuantities: jest
        .fn()
        .mockResolvedValue(new Map([[ingredientId, 100]])),
    };
    auditLogsService = { log: jest.fn().mockResolvedValue(undefined) };
    notificationsService = {
      create: jest.fn().mockResolvedValue(undefined),
      notifyByPermission: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RequisitionsService,
        {
          provide: getModelToken(Requisition.name),
          useValue: requisitionModel,
        },
        {
          provide: IngredientsService,
          useValue: withBatchLookups(ingredientsService),
        },
        { provide: TransfersService, useValue: transfersService },
        { provide: ZonesService, useValue: zonesService },
        { provide: AuditLogsService, useValue: auditLogsService },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: InventoryService, useValue: inventoryService },
      ],
    }).compile();

    service = module.get(RequisitionsService);
  });

  describe('create', () => {
    it('rejects when fromZoneId is not a stock source (WAREHOUSE / receiving zone)', async () => {
      await expect(
        service.create(
          {
            fromZoneId: toZoneId,
            toZoneId,
            items: [{ ingredientId, requestedQuantity: 5 }],
          },
          userId,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(requisitionModel.create).not.toHaveBeenCalled();
    });

    it('snapshots ingredient unit/cost and creates with zeroed approved/fulfilled quantities', async () => {
      const created = buildRequisitionDoc();
      requisitionModel.create.mockResolvedValueOnce(created);

      await service.create(
        {
          fromZoneId: warehouseZoneId,
          toZoneId,
          items: [{ ingredientId, requestedQuantity: 5 }],
        },
        userId,
      );

      expect(requisitionModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'PENDING',
          requestedBy: userId,
          items: [
            expect.objectContaining({
              ingredientId,
              requestedQuantity: 5,
              approvedQuantity: 0,
              fulfilledQuantity: 0,
              unit: 'kg',
              unitCost: 30,
            }),
          ],
        }),
      );
    });

    it('throws ConflictException after exhausting all code-generation retries on duplicate key', async () => {
      requisitionModel.create.mockRejectedValue({ code: 11000 });

      await expect(
        service.create(
          {
            fromZoneId: warehouseZoneId,
            toZoneId,
            items: [{ ingredientId, requestedQuantity: 5 }],
          },
          userId,
        ),
      ).rejects.toThrow(ConflictException);
      expect(requisitionModel.create).toHaveBeenCalledTimes(5);
    });
  });

  describe('approve', () => {
    it('rejects when the requisition is not PENDING', async () => {
      requisitionModel.findById.mockResolvedValueOnce(
        buildRequisitionDoc({ status: 'APPROVED' }),
      );

      await expect(service.approve('id', {}, userId)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('refuses to approve more than the source zone holds', async () => {
      const doc = buildRequisitionDoc();
      requisitionModel.findById.mockResolvedValueOnce(doc);
      inventoryService.getUsableQuantities.mockResolvedValueOnce(
        new Map([[ingredientId, 6]]),
      );

      await expect(service.approve('id', {}, userId)).rejects.toThrow(
        '"ปลาทู" มีของเหลือ 6 กิโลกรัม',
      );
      expect(doc.save).not.toHaveBeenCalled();
    });

    it('refuses to approve nothing at all', async () => {
      requisitionModel.findById.mockResolvedValueOnce(buildRequisitionDoc());

      await expect(
        service.approve(
          'id',
          { items: [{ ingredientId, approvedQuantity: 0 }] },
          userId,
        ),
      ).rejects.toThrow('ต้องอนุมัติอย่างน้อย 1 รายการ');
    });

    it('applies per-item approvedQuantity overrides, defaulting to requestedQuantity, and notifies the requester', async () => {
      const doc = buildRequisitionDoc();
      requisitionModel.findById.mockResolvedValueOnce(doc);

      const result = await service.approve(
        'id',
        { items: [{ ingredientId, approvedQuantity: 7 }] },
        userId,
      );

      expect(result.status).toBe('APPROVED');
      expect(
        (result.items[0] as { approvedQuantity: number }).approvedQuantity,
      ).toBe(7);
      expect(doc.save).toHaveBeenCalled();
      expect(auditLogsService.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'REQUISITION_APPROVED' }),
      );
      expect(notificationsService.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId, type: 'REQUISITION_APPROVED' }),
      );
    });

    it('defaults approvedQuantity to requestedQuantity when no override is given', async () => {
      const doc = buildRequisitionDoc();
      requisitionModel.findById.mockResolvedValueOnce(doc);

      const result = await service.approve('id', {}, userId);

      expect(
        (result.items[0] as { approvedQuantity: number }).approvedQuantity,
      ).toBe(10);
    });
  });

  describe('reject', () => {
    it('rejects when the requisition is not PENDING', async () => {
      requisitionModel.findById.mockResolvedValueOnce(
        buildRequisitionDoc({ status: 'APPROVED' }),
      );

      await expect(
        service.reject('id', { rejectionReason: 'ของหมด' }, userId),
      ).rejects.toThrow(BadRequestException);
    });

    it('sets status to REJECTED and notifies the requester', async () => {
      const doc = buildRequisitionDoc();
      requisitionModel.findById.mockResolvedValueOnce(doc);

      const result = await service.reject(
        'id',
        { rejectionReason: 'ของหมด' },
        userId,
      );

      expect(result.status).toBe('REJECTED');
      expect(result.rejectionReason).toBe('ของหมด');
      expect(notificationsService.create).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'REQUISITION_REJECTED' }),
      );
    });
  });

  describe('cancel', () => {
    it('rejects cancelling a requisition that has already been fulfilled', async () => {
      requisitionModel.findById.mockResolvedValueOnce(
        buildRequisitionDoc({ status: 'FULFILLED' }),
      );

      await expect(service.cancel('id', userId)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('allows cancelling a PENDING requisition', async () => {
      const doc = buildRequisitionDoc();
      requisitionModel.findById.mockResolvedValueOnce(doc);

      const result = await service.cancel('id', userId);

      expect(result.status).toBe('CANCELLED');
    });
  });

  describe('fulfill', () => {
    /** Read before the transfer, again inside its transaction, and once more for the reply. */
    function findsRequisition(doc: ReturnType<typeof buildRequisitionDoc>) {
      requisitionModel.findById
        .mockResolvedValueOnce(doc)
        .mockResolvedValueOnce(doc)
        .mockReturnValueOnce({ lean: () => Promise.resolve(doc) });
      transfersService.executeTransfer.mockImplementation(
        async (
          _input: unknown,
          inSameTransaction: (session: unknown) => Promise<void>,
        ) => inSameTransaction({}),
      );
    }

    it('rejects when the requisition is not APPROVED or PARTIALLY_FULFILLED', async () => {
      requisitionModel.findById.mockResolvedValueOnce(
        buildRequisitionDoc({ status: 'PENDING' }),
      );

      await expect(
        service.fulfill(
          'id',
          { items: [{ ingredientId, quantity: 1 }] },
          userId,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(transfersService.executeTransfer).not.toHaveBeenCalled();
    });

    it('rejects fulfilling more than the remaining approved quantity', async () => {
      const doc = buildRequisitionDoc({
        status: 'APPROVED',
        items: [
          {
            ingredientId: new Types.ObjectId(ingredientId),
            requestedQuantity: 10,
            approvedQuantity: 10,
            fulfilledQuantity: 8,
            unit: 'kg',
            unitCost: 30,
          },
        ],
      });
      requisitionModel.findById.mockResolvedValueOnce(doc);

      await expect(
        service.fulfill(
          'id',
          { items: [{ ingredientId, quantity: 5 }] },
          userId,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(transfersService.executeTransfer).not.toHaveBeenCalled();
    });

    it('executes the transfer and moves to PARTIALLY_FULFILLED when quantity remains', async () => {
      const doc = buildRequisitionDoc({
        status: 'APPROVED',
        items: [
          {
            ingredientId: new Types.ObjectId(ingredientId),
            requestedQuantity: 10,
            approvedQuantity: 10,
            fulfilledQuantity: 0,
            unit: 'kg',
            unitCost: 30,
          },
        ],
      });
      findsRequisition(doc);

      const result = await service.fulfill(
        'id',
        { items: [{ ingredientId, quantity: 6 }] },
        userId,
      );

      expect(transfersService.executeTransfer).toHaveBeenCalledWith(
        expect.objectContaining({
          fromZoneId: warehouseZoneId,
          toZoneId,
          requisitionId: 'id',
          performedBy: userId,
        }),
        expect.any(Function),
      );
      expect(result.status).toBe('PARTIALLY_FULFILLED');
      expect(
        (result.items[0] as { fulfilledQuantity: number }).fulfilledQuantity,
      ).toBe(6);
      expect(result.fulfilledAt).toBeUndefined();
    });

    it('moves to FULFILLED and stamps fulfilledAt once every item is fully issued', async () => {
      const doc = buildRequisitionDoc({
        status: 'PARTIALLY_FULFILLED',
        items: [
          {
            ingredientId: new Types.ObjectId(ingredientId),
            requestedQuantity: 10,
            approvedQuantity: 10,
            fulfilledQuantity: 6,
            unit: 'kg',
            unitCost: 30,
          },
        ],
      });
      findsRequisition(doc);

      const result = await service.fulfill(
        'id',
        { items: [{ ingredientId, quantity: 4 }] },
        userId,
      );

      expect(result.status).toBe('FULFILLED');
      expect(
        (result.items[0] as { fulfilledQuantity: number }).fulfilledQuantity,
      ).toBe(10);
      expect(result.fulfilledAt).toBeInstanceOf(Date);
    });
  });

  describe('reverse', () => {
    const fulfilledDoc = (overrides: Record<string, unknown> = {}) =>
      buildRequisitionDoc({
        status: 'FULFILLED',
        items: [
          {
            ingredientId: new Types.ObjectId(ingredientId),
            requestedQuantity: 24,
            approvedQuantity: 24,
            fulfilledQuantity: 24,
            unit: 'kg',
            unitCost: 0,
          },
        ],
        ...overrides,
      });
    /** getMutableOrThrow awaits findById directly; findById() afterwards calls .lean(). */
    const mockFind = (doc: ReturnType<typeof buildRequisitionDoc>) => {
      requisitionModel.findById
        .mockReturnValueOnce(Promise.resolve(doc))
        .mockReturnValueOnce({
          lean: () => Promise.resolve({ ...doc, status: 'CANCELLED' }),
        });
    };

    it('moves the handed-over stock back and cancels in the same transaction', async () => {
      const reqId = new Types.ObjectId();
      const doc = fulfilledDoc({ _id: reqId });
      mockFind(doc);
      const transferId = new Types.ObjectId();
      transfersService.executeTransfer.mockImplementation(
        async (
          _input: unknown,
          inSameTransaction: (s: unknown, t: unknown) => Promise<void>,
        ) => {
          await inSameTransaction({ session: true }, { _id: transferId });
        },
      );

      const result = await service.reverse(
        reqId.toString(),
        { reason: ' กดผิด ' },
        userId,
      );

      expect(transfersService.executeTransfer).toHaveBeenCalledWith(
        expect.objectContaining({
          fromZoneId: toZoneId,
          toZoneId: warehouseZoneId,
          items: [{ ingredientId, quantity: 24 }],
          requisitionId: reqId.toString(),
          remark: 'ยกเลิกใบเบิก REQ-2026-0001: กดผิด',
        }),
        expect.any(Function),
      );
      expect(requisitionModel.updateOne).toHaveBeenCalledWith(
        { _id: reqId.toString(), status: 'FULFILLED', reversedAt: null },
        {
          $set: expect.objectContaining({
            status: 'CANCELLED',
            reversalReason: 'กดผิด',
            reversalTransferId: transferId,
          }) as Record<string, unknown>,
          $inc: { __v: 1 },
        },
        { session: { session: true } },
      );
      expect(result.status).toBe('CANCELLED');
      expect(auditLogsService.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'REQUISITION_REVERSED' }),
      );
      expect(notificationsService.create).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'REQUISITION_REVERSED' }),
      );
    });

    it('refuses a requisition that has not been fulfilled', async () => {
      requisitionModel.findById.mockResolvedValueOnce(
        buildRequisitionDoc({ status: 'APPROVED' }),
      );

      await expect(
        service.reverse('id', { reason: 'x' }, userId),
      ).rejects.toThrow(BadRequestException);
      expect(transfersService.executeTransfer).not.toHaveBeenCalled();
    });

    it('refuses when the base unit changed since it was handed over', async () => {
      requisitionModel.findById.mockResolvedValueOnce(
        fulfilledDoc({
          items: [
            {
              ingredientId: new Types.ObjectId(ingredientId),
              requestedQuantity: 2,
              approvedQuantity: 2,
              fulfilledQuantity: 2,
              unit: 'CASE',
              unitCost: 0,
            },
          ],
        }),
      );

      await expect(
        service.reverse('id', { reason: 'x' }, userId),
      ).rejects.toThrow(/หน่วยหลัก/);
      expect(transfersService.executeTransfer).not.toHaveBeenCalled();
    });

    it('explains when the requester zone no longer has enough to give back', async () => {
      requisitionModel.findById.mockResolvedValueOnce(fulfilledDoc());
      transfersService.executeTransfer.mockRejectedValue(
        new ConflictException('สต๊อกไม่เพียงพอ'),
      );

      await expect(
        service.reverse('id', { reason: 'x' }, userId),
      ).rejects.toThrow(/Front of House เหลือของไม่พอ/);
      expect(notificationsService.create).not.toHaveBeenCalled();
    });

    it('rolls back when the requisition changed meanwhile', async () => {
      requisitionModel.findById.mockResolvedValueOnce(fulfilledDoc());
      requisitionModel.updateOne.mockResolvedValue({ modifiedCount: 0 });
      transfersService.executeTransfer.mockImplementation(
        async (
          _input: unknown,
          inSameTransaction: (s: unknown, t: unknown) => Promise<void>,
        ) => {
          await inSameTransaction({}, { _id: new Types.ObjectId() });
        },
      );

      await expect(
        service.reverse('id', { reason: 'x' }, userId),
      ).rejects.toThrow(ConflictException);
    });
  });
});
