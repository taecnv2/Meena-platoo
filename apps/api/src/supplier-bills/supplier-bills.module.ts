import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import {
  StockMovement,
  StockMovementSchema,
} from '../stock-movements/schemas/stock-movement.schema';
import { SuppliersModule } from '../suppliers/suppliers.module';
import {
  SupplierBill,
  SupplierBillSchema,
} from './schemas/supplier-bill.schema';
import { SupplierBillsController } from './supplier-bills.controller';
import { SupplierBillsService } from './supplier-bills.service';
import { UnbilledService } from './unbilled.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SupplierBill.name, schema: SupplierBillSchema },
      { name: StockMovement.name, schema: StockMovementSchema },
    ]),
    SuppliersModule,
    AuditLogsModule,
  ],
  controllers: [SupplierBillsController],
  providers: [SupplierBillsService, UnbilledService],
  exports: [SupplierBillsService],
})
export class SupplierBillsModule {}
