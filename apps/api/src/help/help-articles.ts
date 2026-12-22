import { DAILY_OPS_ARTICLES } from './articles/daily-ops.articles';
import { GENERAL_ARTICLES } from './articles/general.articles';
import { SALES_ARTICLES } from './articles/sales.articles';
import { SETUP_ARTICLES } from './articles/setup.articles';
import type { HelpArticle } from './help-article.types';

export const HELP_ARTICLES: HelpArticle[] = [
  ...DAILY_OPS_ARTICLES,
  ...SALES_ARTICLES,
  ...GENERAL_ARTICLES,
  ...SETUP_ARTICLES,
];

/** Shown as starter chips when the chat opens or nothing matched. */
export const POPULAR_ARTICLE_IDS = [
  'requisition-create',
  'stock-in',
  'stock-out',
  'transfer',
  'stock-count',
  'waste',
  'adjust',
  'stock-balance',
  'purchase-order',
  'sales-import',
  'report-ledger',
];
