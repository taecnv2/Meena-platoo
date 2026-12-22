import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  DEFAULT_EXPIRY_WARNING_DAYS,
  DEFAULT_PRICE_ALERT_PERCENT,
  StockSettings,
  StockSettingsDocument,
} from './schemas/stock-settings.schema';

export interface StockSettingsValues {
  priceAlertPercent: number;
  expiryWarningDays: number;
}

const KEY = 'default';

@Injectable()
export class StockSettingsService {
  constructor(
    @InjectModel(StockSettings.name)
    private readonly settingsModel: Model<StockSettingsDocument>,
  ) {}

  async get(): Promise<StockSettingsValues> {
    const saved = await this.settingsModel.findOne({ key: KEY }).lean();
    return {
      priceAlertPercent:
        saved?.priceAlertPercent ?? DEFAULT_PRICE_ALERT_PERCENT,
      expiryWarningDays:
        saved?.expiryWarningDays ?? DEFAULT_EXPIRY_WARNING_DAYS,
    };
  }

  async update(
    changes: Partial<StockSettingsValues>,
  ): Promise<StockSettingsValues> {
    await this.settingsModel.updateOne(
      { key: KEY },
      { $set: changes },
      { upsert: true },
    );
    return this.get();
  }
}
