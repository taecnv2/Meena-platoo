import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { IngredientsModule } from '../ingredients/ingredients.module';
import { BarcodesController } from './barcodes.controller';
import { BarcodesService } from './barcodes.service';
import {
  IngredientBarcode,
  IngredientBarcodeSchema,
} from './schemas/ingredient-barcode.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: IngredientBarcode.name, schema: IngredientBarcodeSchema },
    ]),
    IngredientsModule,
    AuditLogsModule,
  ],
  controllers: [BarcodesController],
  providers: [BarcodesService],
})
export class BarcodesModule {}
