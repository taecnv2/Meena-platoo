import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IngredientsModule } from '../ingredients/ingredients.module';
import { InventoryModule } from '../inventory/inventory.module';
import { ProcurementModule } from '../procurement/procurement.module';
import {
  PurchaseOrder,
  PurchaseOrderSchema,
} from '../purchasing/schemas/purchase-order.schema';
import { RecipesModule } from '../recipes/recipes.module';
import {
  Requisition,
  RequisitionSchema,
} from '../requisitions/schemas/requisition.schema';
import { SalesDay, SalesDaySchema } from '../sales/schemas/sales-day.schema';
import {
  StockCount,
  StockCountSchema,
} from '../stock-counts/schemas/stock-count.schema';
import { StockCountsModule } from '../stock-counts/stock-counts.module';
import {
  StockMovement,
  StockMovementSchema,
} from '../stock-movements/schemas/stock-movement.schema';
import { SupplierBillsModule } from '../supplier-bills/supplier-bills.module';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { UnitsModule } from '../units/units.module';
import { ZonesModule } from '../zones/zones.module';
import { HomeInsightService } from './home-insight.service';
import { IngredientInsightService } from './ingredient-insight.service';
import { InsightsController } from './insights.controller';
import { MoneyInsightService } from './money-insight.service';
import { SupplierInsightService } from './supplier-insight.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: StockMovement.name, schema: StockMovementSchema },
      { name: PurchaseOrder.name, schema: PurchaseOrderSchema },
      { name: Requisition.name, schema: RequisitionSchema },
      { name: StockCount.name, schema: StockCountSchema },
      { name: SalesDay.name, schema: SalesDaySchema },
    ]),
    IngredientsModule,
    InventoryModule,
    ProcurementModule,
    RecipesModule,
    StockCountsModule,
    SuppliersModule,
    SupplierBillsModule,
    UnitsModule,
    ZonesModule,
  ],
  controllers: [InsightsController],
  providers: [
    HomeInsightService,
    MoneyInsightService,
    IngredientInsightService,
    SupplierInsightService,
  ],
})
export class InsightsModule {}
