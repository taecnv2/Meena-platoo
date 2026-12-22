import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IngredientsModule } from '../ingredients/ingredients.module';
import {
  ProductionBatch,
  ProductionBatchSchema,
} from '../production/schemas/production-batch.schema';
import {
  PurchaseOrder,
  PurchaseOrderSchema,
} from '../purchasing/schemas/purchase-order.schema';
import {
  Requisition,
  RequisitionSchema,
} from '../requisitions/schemas/requisition.schema';
import { SalesDay, SalesDaySchema } from '../sales/schemas/sales-day.schema';
import {
  StockCount,
  StockCountSchema,
} from '../stock-counts/schemas/stock-count.schema';
import { Transfer, TransferSchema } from '../transfers/schemas/transfer.schema';
import { Waste, WasteSchema } from '../waste/schemas/waste.schema';
import { UsersModule } from '../users/users.module';
import { ZonesModule } from '../zones/zones.module';
import {
  StockMovement,
  StockMovementSchema,
} from './schemas/stock-movement.schema';
import { MovementReferencesService } from './movement-references.service';
import { StockMovementsController } from './stock-movements.controller';
import { StockMovementsService } from './stock-movements.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: StockMovement.name, schema: StockMovementSchema },
      // Read only, to name the document behind a movement.
      { name: ProductionBatch.name, schema: ProductionBatchSchema },
      { name: PurchaseOrder.name, schema: PurchaseOrderSchema },
      { name: Requisition.name, schema: RequisitionSchema },
      { name: SalesDay.name, schema: SalesDaySchema },
      { name: StockCount.name, schema: StockCountSchema },
      { name: Transfer.name, schema: TransferSchema },
      { name: Waste.name, schema: WasteSchema },
    ]),
    IngredientsModule,
    ZonesModule,
    UsersModule,
  ],
  controllers: [StockMovementsController],
  providers: [StockMovementsService, MovementReferencesService],
  exports: [StockMovementsService],
})
export class StockMovementsModule {}
