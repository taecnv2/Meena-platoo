import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { RequestUser } from '../common/types/authenticated-request';
import { IngredientsService } from '../ingredients/ingredients.service';
import { PurchaseOrder } from '../purchasing/schemas/purchase-order.schema';
import { Requisition } from '../requisitions/schemas/requisition.schema';
import { StockCount } from '../stock-counts/schemas/stock-count.schema';
import { Transfer } from '../transfers/schemas/transfer.schema';
import { Unit } from '../units/schemas/unit.schema';
import { Waste } from '../waste/schemas/waste.schema';
import { StockLotsService } from './stock-lots.service';
import { ZonesService } from '../zones/zones.service';
import { BaseUnitChangeService } from './base-unit-change.service';
import { InventoryService } from './inventory.service';
import { ZoneStock } from './schemas/zone-stock.schema';

/** A chainable stand-in for `Model.find(...)`: .select/.session are no-ops, .lean resolves `rows`. */
function query<T>(rows: T) {
  const chain = {
    select: () => chain,
    session: () => chain,
    lean: () => Promise.resolve(rows),
  };
  return chain;
}

describe('BaseUnitChangeService', () => {
  const ingredientId = new Types.ObjectId().toString();
  const caseUnit = {
    _id: new Types.ObjectId(),
    code: 'CASE',
    name: 'ลัง',
    type: 'COUNT',
    conversionFactor: 1,
    status: 'ACTIVE',
  };
  const bottleUnit = {
    _id: new Types.ObjectId(),
    code: 'BOTTLE',
    name: 'ขวด',
    type: 'COUNT',
    conversionFactor: 1,
    status: 'ACTIVE',
  };
  const barZone = new Types.ObjectId();
  const warehouseZone = new Types.ObjectId();

  const owner: RequestUser = {
    id: new Types.ObjectId().toString(),
    username: 'owner',
    roleId: 'r',
    roleName: 'Owner',
    permissions: ['ingredients.update', 'inventory.adjust'],
    zoneIds: [],
    isSuperScope: true,
    mustChangePassword: false,
  };

  let service: BaseUnitChangeService;
  let balances: Array<{ zoneId: Types.ObjectId; quantity: number }>;
  let openRequisitions: Array<{ code: string }>;
  let inventoryService: {
    increment: jest.Mock;
    decrement: jest.Mock;
    withTransaction: jest.Mock;
  };
  let ingredientsService: {
    findByIdWithUnit: jest.Mock;
    applyBaseUnitChange: jest.Mock;
  };
  let auditLogsService: { log: jest.Mock };

  const stockLotsService = { scale: jest.fn().mockResolvedValue(undefined) };

  beforeEach(async () => {
    balances = [
      { zoneId: warehouseZone, quantity: 5 },
      { zoneId: barZone, quantity: 0.5 },
    ];
    openRequisitions = [];
    inventoryService = {
      increment: jest.fn().mockResolvedValue({}),
      decrement: jest.fn().mockResolvedValue({}),
      withTransaction: jest.fn((fn: (session: unknown) => Promise<unknown>) =>
        fn({}),
      ),
    };
    ingredientsService = {
      findByIdWithUnit: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(ingredientId),
        code: 'ALC-001',
        name: 'เบียร์สิงห์ 620ml',
        baseUnitId: caseUnit,
        unitConversions: [],
        defaultCost: 600,
        minimumStock: 2,
        maximumStock: 10,
      }),
      applyBaseUnitChange: jest.fn().mockResolvedValue(undefined),
    };
    auditLogsService = { log: jest.fn().mockResolvedValue(undefined) };
    const emptyModel = { find: () => query([]), countDocuments: () => 0 };

    const module = await Test.createTestingModule({
      providers: [
        BaseUnitChangeService,
        {
          provide: getModelToken(ZoneStock.name),
          useValue: { find: () => query(balances) },
        },
        {
          provide: getModelToken(Unit.name),
          useValue: { findById: () => query(bottleUnit) },
        },
        {
          provide: getModelToken(Requisition.name),
          useValue: { find: () => query(openRequisitions) },
        },
        { provide: getModelToken(PurchaseOrder.name), useValue: emptyModel },
        { provide: getModelToken(StockCount.name), useValue: emptyModel },
        { provide: getModelToken(Transfer.name), useValue: emptyModel },
        { provide: getModelToken(Waste.name), useValue: emptyModel },
        { provide: IngredientsService, useValue: ingredientsService },
        { provide: InventoryService, useValue: inventoryService },
        {
          provide: ZonesService,
          useValue: {
            findAll: jest.fn().mockResolvedValue([
              { _id: warehouseZone, name: 'คลัง' },
              { _id: barZone, name: 'บาร์' },
            ]),
          },
        },
        { provide: AuditLogsService, useValue: auditLogsService },
        { provide: StockLotsService, useValue: stockLotsService },
      ],
    }).compile();
    service = module.get(BaseUnitChangeService);
  });

  const dto = (extra: Partial<{ factor: number; dryRun: boolean }> = {}) => ({
    ingredientId,
    newBaseUnitId: bottleUnit._id.toString(),
    ...extra,
  });

  it('previews the conversion without writing on a dry run', async () => {
    const plan = await service.change(dto({ factor: 12, dryRun: true }), owner);

    expect(plan.zones).toEqual([
      expect.objectContaining({ zoneName: 'คลัง', before: 5, after: 60 }),
      expect.objectContaining({ zoneName: 'บาร์', before: 0.5, after: 6 }),
    ]);
    expect(plan.after).toEqual(
      expect.objectContaining({
        defaultCost: 50,
        minimumStock: 24,
        maximumStock: 120,
      }),
    );
    expect(plan.blockers).toEqual([]);
    expect(inventoryService.withTransaction).not.toHaveBeenCalled();
  });

  it('asks for the factor when it cannot be derived', async () => {
    const plan = await service.change(dto({ dryRun: true }), owner);

    expect(plan.factor).toBeNull();
    expect(plan.blockers.map((blocker) => blocker.code)).toEqual([
      'FACTOR_REQUIRED',
    ]);
    await expect(service.change(dto(), owner)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('converts every zone with value-neutral UNIT_CHANGE movements and swaps the unit', async () => {
    const plan = await service.change(dto({ factor: 12 }), owner);

    expect(plan.applied).toBe(true);
    expect(ingredientsService.applyBaseUnitChange).toHaveBeenCalledWith(
      ingredientId,
      caseUnit._id.toString(),
      bottleUnit._id.toString(),
      expect.objectContaining({
        defaultCost: 50,
        unitConversions: [{ unitId: caseUnit._id.toString(), factor: 12 }],
      }),
      {},
    );
    expect(inventoryService.increment).toHaveBeenCalledTimes(2);
    expect(inventoryService.increment).toHaveBeenCalledWith(
      expect.objectContaining({
        zoneId: warehouseZone.toString(),
        quantity: 55,
        unit: 'BOTTLE',
        movementType: 'UNIT_CHANGE_IN',
        referenceType: 'UNIT_CHANGE',
        unitCost: 0,
        inputQuantity: 5,
        inputUnit: 'CASE',
      }),
      {},
    );
    expect(auditLogsService.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'INGREDIENT_BASE_UNIT_CHANGED' }),
    );
  });

  it('decrements when the new unit is larger', async () => {
    balances = [{ zoneId: warehouseZone, quantity: 60 }];

    await service.change(dto({ factor: 1 / 12 }), owner);

    expect(inventoryService.decrement).toHaveBeenCalledWith(
      expect.objectContaining({
        quantity: 55,
        movementType: 'UNIT_CHANGE_OUT',
      }),
      {},
    );
  });

  it('refuses while a requisition still holds quantities in the old unit', async () => {
    openRequisitions = [{ code: 'REQ-0007' }];

    await expect(service.change(dto({ factor: 12 }), owner)).rejects.toThrow(
      /REQ-0007/,
    );
    expect(inventoryService.withTransaction).not.toHaveBeenCalled();
  });

  it('requires inventory.adjust and every stocked zone when stock exists', async () => {
    const barManager: RequestUser = {
      ...owner,
      isSuperScope: false,
      zoneIds: [barZone.toString()],
    };

    await expect(
      service.change(dto({ factor: 12 }), barManager),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.change(dto({ factor: 12 }), {
        ...owner,
        permissions: ['ingredients.update'],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets an ingredient without stock change unit with ingredients.update only', async () => {
    balances = [];

    const plan = await service.change(dto({ factor: 12 }), {
      ...owner,
      isSuperScope: false,
      permissions: ['ingredients.update'],
    });

    expect(plan.applied).toBe(true);
    expect(inventoryService.increment).not.toHaveBeenCalled();
  });
});
