import { resolveStockStatus } from '../common/utils/stock-status.util';
import {
  daysLeft,
  suggestedMinimum,
  usageSpanDays,
} from './stock-overview.util';

describe('stock overview helpers', () => {
  const now = new Date('2026-12-22T12:00:00Z');

  it('spreads usage over the window, or the days recorded so far', () => {
    expect(usageSpanDays(now, new Date('2026-01-01T00:00:00Z'))).toBe(30);
    expect(usageSpanDays(now, new Date('2026-12-19T12:00:00Z'))).toBe(3);
    expect(usageSpanDays(now, now)).toBe(1);
    expect(usageSpanDays(now, null)).toBe(30);
  });

  it('counts whole days left and says nothing when there was no usage', () => {
    expect(daysLeft(25, 10)).toBe(2);
    expect(daysLeft(0, 10)).toBe(0);
    expect(daysLeft(25, 0)).toBeNull();
  });

  it('suggests five days of usage as the minimum', () => {
    expect(suggestedMinimum(2.2)).toBe(11);
    expect(suggestedMinimum(0.05)).toBe(0.3);
    expect(suggestedMinimum(0)).toBeNull();
  });

  it('treats exactly the minimum as low, and an empty item as out', () => {
    expect(resolveStockStatus(5, 5)).toBe('LOW_STOCK');
    expect(resolveStockStatus(5.1, 5)).toBe('NORMAL');
    expect(resolveStockStatus(0, 0)).toBe('OUT_OF_STOCK');
  });
});
