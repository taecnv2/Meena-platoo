import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { addDays, businessDate } from '../common/utils/business-date.util';
import { joinNames } from '../common/utils/name-list.util';
import type { AppConfig } from '../config/configuration';
import { IngredientsService } from '../ingredients/ingredients.service';
import { StockExpiryService } from '../inventory/stock-expiry.service';
import { ProcurementService } from '../procurement/procurement.service';
import {
  PurchaseOrder,
  PurchaseOrderDocument,
} from '../purchasing/schemas/purchase-order.schema';
import { costPercent } from '../recipes/recipe-cost.util';
import { UsageVarianceService } from '../reports/usage-variance.service';
import {
  Requisition,
  RequisitionDocument,
} from '../requisitions/schemas/requisition.schema';
import { SalesDay, SalesDayDocument } from '../sales/schemas/sales-day.schema';
import {
  StockCount,
  StockCountDocument,
} from '../stock-counts/schemas/stock-count.schema';
import { UnitsService } from '../units/units.service';
import { Waste, WasteDocument } from '../waste/schemas/waste.schema';
import type { LineAudience } from './schemas/line-recipient.schema';
import type { LineTopic } from './schemas/line-settings.schema';

export interface SummarySection {
  topic: LineTopic;
  title: string;
  detail: string | null;
}

/** Topics that show money, kept from everyone but the owner. */
const OWNER_ONLY: LineTopic[] = ['SALES', 'OVERUSE'];
const NAMES = 5;

export function topicsFor(
  audience: LineAudience,
  topics: LineTopic[],
): LineTopic[] {
  return audience === 'OWNER'
    ? topics
    : topics.filter((topic) => !OWNER_ONLY.includes(topic));
}

@Injectable()
export class LineSummaryService {
  constructor(
    @InjectModel(SalesDay.name)
    private readonly salesDayModel: Model<SalesDayDocument>,
    @InjectModel(Requisition.name)
    private readonly requisitionModel: Model<RequisitionDocument>,
    @InjectModel(PurchaseOrder.name)
    private readonly purchaseOrderModel: Model<PurchaseOrderDocument>,
    @InjectModel(Waste.name)
    private readonly wasteModel: Model<WasteDocument>,
    @InjectModel(StockCount.name)
    private readonly stockCountModel: Model<StockCountDocument>,
    private readonly procurementService: ProcurementService,
    private readonly stockExpiryService: StockExpiryService,
    private readonly usageVarianceService: UsageVarianceService,
    private readonly ingredientsService: IngredientsService,
    private readonly unitsService: UnitsService,
    private readonly configService: ConfigService<AppConfig, true>,
  ) {}

  /** The requested topics that have something to say, in their fixed order. */
  async build(
    topics: LineTopic[],
    reportDate: string,
  ): Promise<SummarySection[]> {
    const builders: Record<LineTopic, () => Promise<SummarySection | null>> = {
      SALES: () => this.sales(reportDate),
      REORDER: () => this.reorder(),
      EXPIRY: () => this.expiry(),
      OVERUSE: () => this.overuse(reportDate),
      APPROVALS: () => this.approvals(),
    };
    const sections = await Promise.all(
      (Object.keys(builders) as LineTopic[])
        .filter((topic) => topics.includes(topic))
        .map((topic) => builders[topic]()),
    );
    return sections.filter((section) => section !== null);
  }

  toText(reportDate: string, sections: SummarySection[]): string {
    const link = this.configService
      .get('corsOrigin', { infer: true })
      .split(',')[0]
      .trim();
    return [
      `สรุปร้าน ${thaiDate(reportDate)}`,
      ...sections.map((section) =>
        [section.title, section.detail].filter(Boolean).join('\n'),
      ),
      `เปิดดูในระบบ: ${link}`,
    ].join('\n\n');
  }

  private async sales(date: string): Promise<SummarySection> {
    const day = await this.salesDayModel
      .findOne({ date, status: 'ACTIVE' })
      .lean();
    if (!day) {
      return {
        topic: 'SALES',
        title: `ยังไม่ได้บันทึกยอดขาย ${thaiDate(date)}`,
        detail: null,
      };
    }
    const cost = day.lines.reduce((sum, line) => sum + line.cost, 0);
    // Fees and other ignored lines carry no cost, so they would make the % look too good.
    const costed = day.lines
      .filter((line) => line.kind !== 'IGNORE')
      .reduce((sum, line) => sum + line.amount, 0);
    const percent = costPercent(cost, costed);
    return {
      topic: 'SALES',
      title: `ขายได้ ${baht(day.totalAmount)}`,
      detail: `ต้นทุนวัตถุดิบ ${baht(cost)}${percent === null ? '' : ` (${percent}%)`}`,
    };
  }

  private async reorder(): Promise<SummarySection> {
    const [{ rows }, names] = await Promise.all([
      this.procurementService.getReorderSuggestions(),
      this.names(),
    ]);
    const urgent = rows.filter((row) => row.isUrgent);
    return urgent.length === 0
      ? { topic: 'REORDER', title: 'ไม่มีของที่ต้องสั่งวันนี้', detail: null }
      : {
          topic: 'REORDER',
          title: `ควรสั่งวันนี้ ${urgent.length} รายการ`,
          detail: joinNames(
            urgent.map((row) => names.get(row.ingredientId) ?? ''),
            NAMES,
          ),
        };
  }

  private async expiry(): Promise<SummarySection> {
    const [{ lots }, names] = await Promise.all([
      this.stockExpiryService.getOverview(),
      this.names(),
    ]);
    const open = lots.filter((lot) => !lot.isWastePending);
    const expired = open.filter((lot) => lot.status === 'EXPIRED');
    const expiring = open.filter((lot) => lot.status === 'EXPIRING');
    if (expired.length + expiring.length === 0) {
      return { topic: 'EXPIRY', title: 'ไม่มีของใกล้หมดอายุ', detail: null };
    }
    const list = (rows: typeof lots) =>
      joinNames(
        rows.map((lot) => names.get(lot.ingredientId) ?? ''),
        NAMES,
      );
    return {
      topic: 'EXPIRY',
      title: `หมดอายุแล้ว ${expired.length} · ใกล้หมดอายุ ${expiring.length}`,
      detail: [
        expired.length > 0 ? `ห้ามใช้: ${list(expired)}` : null,
        expiring.length > 0 ? `รีบใช้: ${list(expiring)}` : null,
      ]
        .filter(Boolean)
        .join('\n'),
    };
  }

  /** Only on days with a stock count: between counts the figure does not change. */
  private async overuse(reportDate: string): Promise<SummarySection | null> {
    const report = await this.usageVarianceService.getReport({
      dateFrom: addDays(reportDate, -6),
      dateTo: reportDate,
    });
    if (
      !report.lastCountedAt ||
      businessDate(report.lastCountedAt) < reportDate
    ) {
      return null;
    }
    const over = report.rows.filter((row) => row.isOver);
    if (over.length === 0) {
      return { topic: 'OVERUSE', title: 'ใช้ของตรงตามสูตร', detail: null };
    }
    const [names, context] = await Promise.all([
      this.names(),
      this.unitNames(),
    ]);
    const [top] = over;
    return {
      topic: 'OVERUSE',
      title: `ใช้เกินสูตร ${over.length} รายการ`,
      detail: `มากสุด ${names.get(top.ingredientId) ?? '-'} +${top.difference} ${context.get(top.ingredientId) ?? ''} (${baht(top.differenceValue)})`,
    };
  }

  private async approvals(): Promise<SummarySection> {
    const [requisitions, orders, waste, counts] = await Promise.all([
      this.requisitionModel.countDocuments({ status: 'PENDING' }),
      this.purchaseOrderModel.countDocuments({ status: 'PENDING' }),
      this.wasteModel.countDocuments({ status: 'PENDING_APPROVAL' }),
      this.stockCountModel.countDocuments({ status: 'PENDING_APPROVAL' }),
    ]);
    const parts = [
      [requisitions, 'ใบเบิก'],
      [orders, 'ใบสั่งซื้อ'],
      [waste, 'ของเสีย'],
      [counts, 'ผลตรวจนับ'],
    ] as const;
    const total = parts.reduce((sum, [count]) => sum + count, 0);
    return total === 0
      ? { topic: 'APPROVALS', title: 'ไม่มีงานรออนุมัติ', detail: null }
      : {
          topic: 'APPROVALS',
          title: `งานรออนุมัติ ${total} รายการ`,
          detail: parts
            .filter(([count]) => count > 0)
            .map(([count, label]) => `${label} ${count}`)
            .join(' · '),
        };
  }

  private async names(): Promise<Map<string, string>> {
    const rows = (await this.ingredientsService.findAll()) as unknown as Array<{
      _id: Types.ObjectId;
      name: string;
    }>;
    return new Map(rows.map((row) => [row._id.toString(), row.name]));
  }

  /** Ingredient id -> its base unit's name. */
  private async unitNames(): Promise<Map<string, string>> {
    const [ingredients, units] = (await Promise.all([
      this.ingredientsService.findAll(),
      this.unitsService.findAll(),
    ])) as unknown as [
      Array<{ _id: Types.ObjectId; baseUnitId: Types.ObjectId }>,
      Array<{ _id: Types.ObjectId; name: string }>,
    ];
    const nameById = new Map(
      units.map((unit) => [unit._id.toString(), unit.name]),
    );
    return new Map(
      ingredients.map((row) => [
        row._id.toString(),
        nameById.get(row.baseUnitId.toString()) ?? '',
      ]),
    );
  }
}

function baht(value: number): string {
  return `฿${Math.round(value).toLocaleString('en-US')}`;
}

function thaiDate(date: string): string {
  return new Intl.DateTimeFormat('th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date));
}
