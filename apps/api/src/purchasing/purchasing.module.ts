import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { IngredientsModule } from '../ingredients/ingredients.module';
import { InventoryModule } from '../inventory/inventory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { UnitsModule } from '../units/units.module';
import { ZonesModule } from '../zones/zones.module';
import {
  PurchaseOrder,
  PurchaseOrderSchema,
} from './schemas/purchase-order.schema';
import { PurchaseOrderDocumentService } from './purchase-order-document.service';
import { PurchasingController } from './purchasing.controller';
import { PurchasingService } from './purchasing.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: PurchaseOrder.name, schema: PurchaseOrderSchema },
    ]),
    IngredientsModule,
    InventoryModule,
    ZonesModule,
    SuppliersModule,
    UnitsModule,
    AuditLogsModule,
    NotificationsModule,
  ],
  controllers: [PurchasingController],
  providers: [PurchasingService, PurchaseOrderDocumentService],
  exports: [PurchasingService],
})
export class PurchasingModule {}
