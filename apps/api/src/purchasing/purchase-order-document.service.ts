import { BadRequestException, Injectable } from '@nestjs/common';
import { IngredientsService } from '../ingredients/ingredients.service';
import { SuppliersService } from '../suppliers/suppliers.service';
import { UnitsService } from '../units/units.service';
import { ZonesService } from '../zones/zones.service';
import { buildOrderPdf } from './purchase-order-pdf';
import { PurchasingService, WAITING_STATUSES } from './purchasing.service';
import type { PurchaseOrder } from './schemas/purchase-order.schema';

/** The paper a supplier gets for an approved order. */
@Injectable()
export class PurchaseOrderDocumentService {
  constructor(
    private readonly purchasingService: PurchasingService,
    private readonly suppliersService: SuppliersService,
    private readonly zonesService: ZonesService,
    private readonly ingredientsService: IngredientsService,
    private readonly unitsService: UnitsService,
  ) {}

  async create(id: string): Promise<{ code: string; file: Buffer }> {
    const order = (await this.purchasingService.findById(
      id,
    )) as PurchaseOrder & { createdAt: Date };
    if (!WAITING_STATUSES.includes(order.status)) {
      throw new BadRequestException(
        'ส่งให้ Supplier ได้เฉพาะใบสั่งซื้อที่อนุมัติแล้วและยังรับของไม่ครบ',
      );
    }
    const [supplier, zone, ingredients, units] = await Promise.all([
      this.suppliersService.findById(order.supplierId.toString()),
      this.zonesService.findById(order.deliveryZoneId.toString()),
      this.ingredientsService.findManyWithUnit(
        order.items.map((item) => item.ingredientId.toString()),
      ),
      this.unitsService.findAll(),
    ]);
    const unitNames = new Map(units.map((unit) => [unit.code, unit.name]));
    const file = await buildOrderPdf({
      code: order.code,
      orderedAt: order.createdAt,
      expectedOn: order.expectedOn ?? null,
      deliverTo: zone.name,
      supplier,
      lines: order.items.map((item) => ({
        name: ingredients.get(item.ingredientId.toString())!.name,
        quantity: item.orderedQuantity,
        unit: unitNames.get(item.unit) ?? item.unit,
        unitCost: item.unitCost,
      })),
    });
    return { code: order.code, file };
  }
}
