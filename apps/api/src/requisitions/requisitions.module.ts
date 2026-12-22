import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { IngredientsModule } from '../ingredients/ingredients.module';
import { InventoryModule } from '../inventory/inventory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TransfersModule } from '../transfers/transfers.module';
import { ZonesModule } from '../zones/zones.module';
import { Requisition, RequisitionSchema } from './schemas/requisition.schema';
import {
  RequisitionTemplate,
  RequisitionTemplateSchema,
} from './schemas/requisition-template.schema';
import { RequisitionTemplatesService } from './requisition-templates.service';
import { RequisitionsController } from './requisitions.controller';
import { RequisitionsService } from './requisitions.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Requisition.name, schema: RequisitionSchema },
      { name: RequisitionTemplate.name, schema: RequisitionTemplateSchema },
    ]),
    IngredientsModule,
    InventoryModule,
    TransfersModule,
    ZonesModule,
    AuditLogsModule,
    NotificationsModule,
  ],
  controllers: [RequisitionsController],
  providers: [RequisitionsService, RequisitionTemplatesService],
  exports: [RequisitionsService],
})
export class RequisitionsModule {}
