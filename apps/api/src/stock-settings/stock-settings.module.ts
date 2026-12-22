import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  StockSettings,
  StockSettingsSchema,
} from './schemas/stock-settings.schema';
import { StockSettingsService } from './stock-settings.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: StockSettings.name, schema: StockSettingsSchema },
    ]),
  ],
  providers: [StockSettingsService],
  exports: [StockSettingsService],
})
export class StockSettingsModule {}
