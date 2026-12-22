import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import {
  Category,
  type CategoryDocument,
} from '../categories/schemas/category.schema';
import {
  addDays,
  businessDate,
  firstOfMonth,
  isCalendarDate,
  startOfBusinessDate,
} from '../common/utils/business-date.util';
import {
  Ingredient,
  type IngredientDocument,
} from '../ingredients/schemas/ingredient.schema';
import {
  StockMovement,
  type MovementType,
  type StockMovementDocument,
} from '../stock-movements/schemas/stock-movement.schema';
import { Zone, type ZoneDocument } from '../zones/schemas/zone.schema';
import {
  COST_GROUPS,
  costChange,
  previousPeriod,
  type CostChange,
  type CostGroup,
  type DatePeriod,
} from './cost-breakdown.util';

export interface CostRow extends CostChange {
  id: string;
  name: string;
}

export interface CostBreakdown {
  current: DatePeriod;
  previous: DatePeriod;
  total: CostChange;
  groups: Array<{ group: CostGroup } & CostChange>;
  byCategory: CostRow[];
  /** The most expensive ones only. */
  byIngredient: CostRow[];
  byZone: CostRow[];
}

const TOP_INGREDIENTS = 20;
/** The same movements as the cost report: transfers and production only move value around. */
const COST_TYPES: MovementType[] = [
  'STOCK_OUT',
  'AUTO_DEDUCTION',
  'AUTO_DEDUCTION_CANCEL',
  'WASTE',
  'ADJUSTMENT_OUT',
];

interface CostCell {
  _id: {
    ingredientId: Types.ObjectId;
    zoneId: Types.ObjectId;
    group: CostGroup;
  };
  cost: number;
}

@Injectable()
export class CostBreakdownService {
  constructor(
    @InjectModel(StockMovement.name)
    private readonly movementModel: Model<StockMovementDocument>,
    @InjectModel(Ingredient.name)
    private readonly ingredientModel: Model<IngredientDocument>,
    @InjectModel(Category.name)
    private readonly categoryModel: Model<CategoryDocument>,
    @InjectModel(Zone.name)
    private readonly zoneModel: Model<ZoneDocument>,
  ) {}

  async getBreakdown(filter: {
    dateFrom?: string;
    dateTo?: string;
    zoneId?: string;
  }): Promise<CostBreakdown> {
    const current = resolvePeriod(filter.dateFrom, filter.dateTo);
    if (filter.zoneId && !isValidObjectId(filter.zoneId)) {
      throw new BadRequestException('โซนไม่ถูกต้อง');
    }
    const previous = previousPeriod(current);
    const [now, before, ingredients, categories, zones] = await Promise.all([
      this.loadCells(current, filter.zoneId),
      this.loadCells(previous, filter.zoneId),
      this.ingredientModel.find().select('name categoryId').lean(),
      this.categoryModel.find().select('name').lean(),
      this.zoneModel.find().select('name').lean(),
    ]);
    const ingredientById = new Map(
      ingredients.map((row) => [row._id.toString(), row]),
    );
    const nameOf = (rows: Array<{ _id: Types.ObjectId; name: string }>) => {
      const names = new Map(rows.map((row) => [row._id.toString(), row.name]));
      return (id: string) => names.get(id) ?? 'ไม่ระบุ';
    };
    const total = sumBy(now, () => 'all').get('all') ?? 0;
    const compare = (
      keyOf: (cell: CostCell) => string,
      name: (id: string) => string,
    ): CostRow[] => {
      const currentCosts = sumBy(now, keyOf);
      const previousCosts = sumBy(before, keyOf);
      return [...new Set([...currentCosts.keys(), ...previousCosts.keys()])]
        .map((id) => ({
          id,
          name: name(id),
          ...costChange(
            currentCosts.get(id) ?? 0,
            previousCosts.get(id) ?? 0,
            total,
          ),
        }))
        .filter((row) => row.cost !== 0 || row.previousCost !== 0)
        .sort((a, b) => b.cost - a.cost || b.previousCost - a.previousCost);
    };
    const groupsNow = sumBy(now, (cell) => cell._id.group);
    const groupsBefore = sumBy(before, (cell) => cell._id.group);
    return {
      current,
      previous,
      total: costChange(
        total,
        sumBy(before, () => 'all').get('all') ?? 0,
        total,
      ),
      groups: COST_GROUPS.map((group) => ({
        group,
        ...costChange(
          groupsNow.get(group) ?? 0,
          groupsBefore.get(group) ?? 0,
          total,
        ),
      })),
      byCategory: compare(
        (cell) =>
          ingredientById
            .get(cell._id.ingredientId.toString())
            ?.categoryId?.toString() ?? '',
        nameOf(categories),
      ),
      byIngredient: compare(
        (cell) => cell._id.ingredientId.toString(),
        nameOf(ingredients),
      ).slice(0, TOP_INGREDIENTS),
      byZone: compare((cell) => cell._id.zoneId.toString(), nameOf(zones)),
    };
  }

  private loadCells(period: DatePeriod, zoneId?: string): Promise<CostCell[]> {
    return this.movementModel.aggregate<CostCell>([
      {
        $match: {
          movementType: { $in: COST_TYPES },
          createdAt: {
            $gte: startOfBusinessDate(period.from),
            $lt: startOfBusinessDate(addDays(period.to, 1)),
          },
          ...(zoneId ? { zoneId: new Types.ObjectId(zoneId) } : {}),
        },
      },
      {
        $group: {
          _id: {
            ingredientId: '$ingredientId',
            zoneId: '$zoneId',
            group: {
              $switch: {
                branches: [
                  {
                    case: { $eq: ['$movementType', 'WASTE'] },
                    then: 'WASTE',
                  },
                  {
                    case: { $eq: ['$movementType', 'ADJUSTMENT_OUT'] },
                    then: 'SHORTAGE',
                  },
                  {
                    case: {
                      $and: [
                        { $eq: ['$movementType', 'STOCK_OUT'] },
                        { $eq: ['$reason', 'STAFF_MEAL'] },
                      ],
                    },
                    then: 'STAFF_MEAL',
                  },
                ],
                default: 'USED',
              },
            },
          },
          cost: {
            $sum: {
              $cond: [
                { $eq: ['$movementType', 'AUTO_DEDUCTION_CANCEL'] },
                { $multiply: ['$totalCost', -1] },
                '$totalCost',
              ],
            },
          },
        },
      },
    ]);
  }
}

/** Defaults to this month; days that haven't happened yet are cut off so the comparison is fair. */
function resolvePeriod(dateFrom?: string, dateTo?: string): DatePeriod {
  for (const date of [dateFrom, dateTo]) {
    if (date && !isCalendarDate(date)) {
      throw new BadRequestException('วันที่ไม่ถูกต้อง');
    }
  }
  const today = businessDate();
  const to = dateTo && dateTo < today ? dateTo : today;
  const from = dateFrom ?? firstOfMonth(to);
  if (from > to) {
    throw new BadRequestException(
      from > today
        ? 'ช่วงวันที่นี้ยังมาไม่ถึง'
        : 'วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด',
    );
  }
  return { from, to };
}

function sumBy(
  cells: CostCell[],
  keyOf: (cell: CostCell) => string,
): Map<string, number> {
  const result = new Map<string, number>();
  for (const cell of cells) {
    const key = keyOf(cell);
    result.set(key, (result.get(key) ?? 0) + cell.cost);
  }
  return result;
}
