import { Test, TestingModule } from '@nestjs/testing';
import { businessYear } from '../common/utils/business-date.util';
import { ConflictException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { IngredientsService } from '../ingredients/ingredients.service';
import { InventoryService } from '../inventory/inventory.service';
import { StockLotsService } from '../inventory/stock-lots.service';
import { NotificationsService } from '../notifications/notifications.service';
import { WastePhotosService } from './waste-photos.service';
import { WasteService } from './waste.service';
import { Waste } from './schemas/waste.schema';

describe('WasteService', () => {
  let service: WasteService;
  let wasteModel: {
    create: jest.Mock;
    countDocuments: jest.Mock;
    findById: jest.Mock;
  };
  let ingredientsService: {
    findByIdWithUnit: jest.Mock;
    resolveQuantity: jest.Mock;
  };
  let inventoryService: { withTransaction: jest.Mock; decrement: jest.Mock };
  let auditLogsService: { log: jest.Mock };
  let notificationsService: {
    create: jest.Mock;
    notifyByPermission: jest.Mock;
  };

  const ingredientId = new Types.ObjectId().toString();
  const zoneId = new Types.ObjectId().toString();
  const userId = new Types.ObjectId().toString();

  let wastePhotosService: { save: jest.Mock };

  beforeEach(async () => {
    wastePhotosService = { save: jest.fn().mockResolvedValue(undefined) };
    wasteModel = {
      create: jest.fn(),
      countDocuments: jest.fn().mockResolvedValue(0),
      findById: jest.fn(),
    };
    ingredientsService = {
      findByIdWithUnit: jest.fn().mockResolvedValue({
        _id: ingredientId,
        baseUnitId: { code: 'kg' },
        defaultCost: 30,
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
    inventoryService = {
      withTransaction: jest.fn((fn: (session: unknown) => Promise<unknown>) =>
        fn({}),
      ),
      decrement: jest.fn().mockResolvedValue(undefined),
    };
    auditLogsService = { log: jest.fn().mockResolvedValue(undefined) };
    notificationsService = {
      create: jest.fn().mockResolvedValue(undefined),
      notifyByPermission: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WasteService,
        { provide: getModelToken(Waste.name), useValue: wasteModel },
        { provide: IngredientsService, useValue: ingredientsService },
        { provide: InventoryService, useValue: inventoryService },
        { provide: AuditLogsService, useValue: auditLogsService },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: StockLotsService, useValue: { findById: jest.fn() } },
        { provide: WastePhotosService, useValue: wastePhotosService },
      ],
    }).compile();

    service = module.get(WasteService);
  });

  describe('photo', () => {
    it('stores the photo under the id of the report and never writes a report without it', async () => {
      const photo = 'data:image/jpeg;base64,/9j/';
      const dto = {
        zoneId,
        ingredientId,
        quantity: 2,
        reason: 'SPOILED' as const,
        photo,
      };
      wasteModel.create.mockResolvedValue({
        toObject: () => ({ _id: new Types.ObjectId() }),
      });
      await service.create(dto, userId);
      const [wasteId] = wastePhotosService.save.mock.calls[0] as [unknown];
      expect(wastePhotosService.save).toHaveBeenCalledWith(wasteId, photo);
      expect(wasteModel.create).toHaveBeenCalledWith(
        expect.objectContaining({ _id: wasteId, hasPhoto: true }),
      );

      wasteModel.create.mockClear();
      wastePhotosService.save.mockRejectedValue(new Error('bad photo'));
      await expect(service.create(dto, userId)).rejects.toThrow('bad photo');
      expect(wasteModel.create).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('generates a WS-{year}-{seq} code, snapshots the ingredient unit/cost, and leaves stock untouched', async () => {
      const wasteId = new Types.ObjectId();
      const created = {
        toObject: () => ({
          _id: wasteId,
          code: 'WS-mock',
          zoneId,
          ingredientId,
          quantity: 2,
          reason: 'SPOILED',
        }),
      };
      wasteModel.create.mockResolvedValue(created);

      await service.create(
        {
          zoneId,
          ingredientId,
          quantity: 2,
          reason: 'SPOILED',
          remark: 'เน่าเสีย',
        },
        userId,
      );

      const year = businessYear();
      expect(wasteModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          code: `WS-${year}-0001`,
          zoneId,
          ingredientId,
          quantity: 2,
          unit: 'kg',
          reason: 'SPOILED',
          unitCost: 30,
          status: 'PENDING_APPROVAL',
          reportedBy: userId,
          remark: 'เน่าเสีย',
        }),
      );
      expect(inventoryService.decrement).not.toHaveBeenCalled();
      expect(auditLogsService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          userId,
          action: 'WASTE_CREATED',
          entity: 'Waste',
          entityId: wasteId.toString(),
        }),
      );
    });

    it('throws ConflictException with Thai message after exhausting all retries on duplicate key errors', async () => {
      wasteModel.create.mockRejectedValue({ code: 11000 });

      await expect(
        service.create(
          { zoneId, ingredientId, quantity: 2, reason: 'SPOILED' },
          userId,
        ),
      ).rejects.toThrow(
        new ConflictException(
          'ไม่สามารถสร้างเลขที่รายการของเสียได้ กรุณาลองใหม่',
        ),
      );
      expect(wasteModel.create).toHaveBeenCalledTimes(5);
    });
  });

  describe('status transitions', () => {
    function mutableDoc(overrides: Record<string, unknown>) {
      const doc: Record<string, unknown> = {
        _id: new Types.ObjectId(),
        code: 'WS-mock',
        status: 'PENDING_APPROVAL',
        zoneId,
        ingredientId,
        quantity: 2,
        unit: 'kg',
        unitCost: 30,
        reason: 'SPOILED',
        remark: null,
        reportedBy: new Types.ObjectId(),
        save: jest.fn().mockResolvedValue(undefined),
        ...overrides,
      };
      doc.toObject = jest.fn(() => ({
        _id: doc._id,
        code: doc.code,
        status: doc.status,
        reportedBy: doc.reportedBy,
        rejectionReason: doc.rejectionReason ?? null,
      }));
      return doc;
    }

    it('rejects approve when the waste record is not PENDING_APPROVAL', async () => {
      wasteModel.findById.mockResolvedValue(mutableDoc({ status: 'APPROVED' }));
      await expect(service.approve('w-1', userId)).rejects.toThrow(
        'รายการของเสียนี้ไม่อยู่ในสถานะรออนุมัติ',
      );
    });

    it('rejects reject() when the waste record is not PENDING_APPROVAL', async () => {
      wasteModel.findById.mockResolvedValue(mutableDoc({ status: 'REJECTED' }));
      await expect(
        service.reject('w-1', { rejectionReason: 'ข้อมูลไม่ถูกต้อง' }, userId),
      ).rejects.toThrow('รายการของเสียนี้ไม่อยู่ในสถานะรออนุมัติ');
    });

    it('decrements stock and moves PENDING_APPROVAL to APPROVED on approve', async () => {
      const doc = mutableDoc({ status: 'PENDING_APPROVAL' });
      wasteModel.findById.mockResolvedValue(doc);

      await service.approve('w-1', userId);

      expect(inventoryService.decrement).toHaveBeenCalledWith(
        expect.objectContaining({
          ingredientId,
          zoneId,
          quantity: 2,
          unit: 'kg',
          movementType: 'WASTE',
          referenceType: 'WASTE',
          unitCost: 30,
          performedBy: userId,
        }),
        expect.anything(),
      );
      expect(doc.status).toBe('APPROVED');
      expect(doc.approvedBy).toEqual(new Types.ObjectId(userId));
      expect(doc.approvedAt).toBeInstanceOf(Date);
      expect(auditLogsService.log).toHaveBeenCalledWith(
        expect.objectContaining({ userId, action: 'WASTE_APPROVED' }),
      );
    });

    it('propagates ConflictException from insufficient stock without changing status', async () => {
      inventoryService.decrement.mockRejectedValue(
        new ConflictException('สต๊อกไม่เพียงพอ'),
      );
      const doc = mutableDoc({ status: 'PENDING_APPROVAL' });
      wasteModel.findById.mockResolvedValue(doc);

      await expect(service.approve('w-1', userId)).rejects.toThrow(
        'สต๊อกไม่เพียงพอ',
      );
      expect(doc.status).toBe('PENDING_APPROVAL');
      expect(doc.save).not.toHaveBeenCalled();
      expect(auditLogsService.log).not.toHaveBeenCalled();
    });

    it('records rejectedBy/rejectionReason and moves PENDING_APPROVAL to REJECTED', async () => {
      const doc = mutableDoc({ status: 'PENDING_APPROVAL' });
      wasteModel.findById.mockResolvedValue(doc);

      await service.reject(
        'w-1',
        { rejectionReason: 'ข้อมูลไม่ถูกต้อง' },
        userId,
      );

      expect(doc.status).toBe('REJECTED');
      expect(doc.rejectedBy).toEqual(new Types.ObjectId(userId));
      expect(doc.rejectionReason).toBe('ข้อมูลไม่ถูกต้อง');
      expect(auditLogsService.log).toHaveBeenCalledWith(
        expect.objectContaining({ userId, action: 'WASTE_REJECTED' }),
      );
    });
  });
});
