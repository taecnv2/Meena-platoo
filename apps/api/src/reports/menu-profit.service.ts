import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  addDays,
  businessDate,
  isCalendarDate,
} from '../common/utils/business-date.util';
import { costPercent } from '../recipes/recipe-cost.util';
import { round2 } from '../common/utils/number.util';
import { RecipesService } from '../recipes/recipes.service';
import { SalesDay, SalesDayDocument } from '../sales/schemas/sales-day.schema';

export interface MenuProfitRow {
  recipeId: string;
  name: string;
  status: 'ACTIVE' | 'INACTIVE';
  ingredientCount: number;
  /** Per serving at today's price and ingredient costs. */
  sellingPrice: number;
  cost: number;
  costPercent: number | null;
  profit: number;
  isOverTarget: boolean;
  isCostIncomplete: boolean;
  suggestedPrice: number | null;
  /** What was really sold in the period, at the costs of each day. */
  soldQuantity: number;
  soldAmount: number;
  soldCost: number;
  soldProfit: number;
}

export interface MenuProfitReport {
  dateFrom: string;
  dateTo: string;
  targetPercent: number;
  /** Days of the period with recorded sales. */
  salesDays: number;
  totals: {
    amount: number;
    cost: number;
    costPercent: number | null;
    profit: number;
  };
  /** Sold without a recipe (drinks sold as is, delivery fees...), left out of the totals. */
  otherAmount: number;
  overTargetCount: number;
  rows: MenuProfitRow[];
}

const DEFAULT_DAYS = 30;

@Injectable()
export class MenuProfitService {
  constructor(
    @InjectModel(SalesDay.name)
    private readonly salesDayModel: Model<SalesDayDocument>,
    private readonly recipesService: RecipesService,
  ) {}

  async getReport(
    dateFrom?: string,
    dateTo?: string,
  ): Promise<MenuProfitReport> {
    if ([dateFrom, dateTo].some((date) => date && !isCalendarDate(date))) {
      throw new BadRequestException('วันที่ไม่ถูกต้อง');
    }
    const to = dateTo || businessDate();
    const from = dateFrom || addDays(to, 1 - DEFAULT_DAYS);
    const [{ recipes, foodCostTargetPercent }, days] = await Promise.all([
      this.recipesService.findAll(),
      this.salesDayModel
        .find({ date: { $gte: from, $lte: to }, status: 'ACTIVE' })
        .select('lines.recipeId lines.quantity lines.amount lines.cost')
        .lean(),
    ]);
    const sold = new Map<
      string,
      { quantity: number; amount: number; cost: number }
    >();
    let otherAmount = 0;
    for (const line of days.flatMap((day) => day.lines)) {
      if (!line.recipeId) {
        otherAmount += line.amount;
        continue;
      }
      const id = line.recipeId.toString();
      const total = sold.get(id) ?? { quantity: 0, amount: 0, cost: 0 };
      total.quantity += line.quantity;
      total.amount += line.amount;
      total.cost += line.cost;
      sold.set(id, total);
    }
    const rows = recipes
      .filter((recipe) => recipe.status === 'ACTIVE' || sold.has(recipe._id))
      .map((recipe): MenuProfitRow => {
        const total = sold.get(recipe._id);
        return {
          recipeId: recipe._id,
          name: recipe.name,
          status: recipe.status,
          ingredientCount: recipe.lines.length,
          sellingPrice: recipe.sellingPrice,
          cost: recipe.cost,
          costPercent: recipe.costPercent,
          profit: round2(recipe.sellingPrice - recipe.cost),
          isOverTarget: recipe.suggestedPrice !== null,
          isCostIncomplete: recipe.isCostIncomplete,
          suggestedPrice: recipe.suggestedPrice,
          soldQuantity: round2(total?.quantity ?? 0),
          soldAmount: round2(total?.amount ?? 0),
          soldCost: round2(total?.cost ?? 0),
          soldProfit: round2((total?.amount ?? 0) - (total?.cost ?? 0)),
        };
      })
      .sort(
        (a, b) =>
          b.soldProfit - a.soldProfit || a.name.localeCompare(b.name, 'th'),
      );
    const amount = round2(rows.reduce((sum, row) => sum + row.soldAmount, 0));
    const cost = round2(rows.reduce((sum, row) => sum + row.soldCost, 0));
    return {
      dateFrom: from,
      dateTo: to,
      targetPercent: foodCostTargetPercent,
      salesDays: days.length,
      totals: {
        amount,
        cost,
        costPercent: costPercent(cost, amount),
        profit: round2(amount - cost),
      },
      otherAmount: round2(otherAmount),
      overTargetCount: rows.filter(
        (row) => row.isOverTarget && row.status === 'ACTIVE',
      ).length,
      rows,
    };
  }
}
