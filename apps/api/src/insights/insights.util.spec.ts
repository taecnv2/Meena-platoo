import type { MovementType } from '../stock-movements/schemas/stock-movement.schema';
import { withBalances } from './balance-trail.util';
import {
  deliveredOn,
  judgeDelivery,
  onTimeRecord,
} from './supplier-delivery.util';
import { zoneNeed } from './zone-need.util';

describe('withBalances', () => {
  const move = (
    zoneId: string,
    movementType: MovementType,
    quantity: number,
  ) => ({
    zoneId,
    movementType,
    quantity,
  });

  it('walks each zone back from what it holds now', () => {
    const rows = withBalances(
      [
        move('cold', 'TRANSFER_OUT', 6),
        move('kitchen', 'TRANSFER_IN', 6),
        move('cold', 'STOCK_IN', 10),
        move('kitchen', 'WASTE', 1),
      ],
      new Map([
        ['cold', 12],
        ['kitchen', 9],
      ]),
    );
    expect(rows.map((row) => row.balanceAfter)).toEqual([12, 9, 18, 3]);
  });

  it('treats a zone that is not on the list as empty', () => {
    expect(
      withBalances([move('bar', 'STOCK_OUT', 2)], new Map())[0].balanceAfter,
    ).toBe(0);
  });
});

describe('judgeDelivery', () => {
  const today = '2026-12-22';
  const at = (date: string) => new Date(`${date}T10:00:00+07:00`);

  it('compares the last delivery with the agreed date', () => {
    const order = { status: 'RECEIVED', expectedOn: '2026-12-18' };
    expect(
      judgeDelivery({ ...order, lastReceivedAt: at('2026-12-18') }, today),
    ).toBe('ON_TIME');
    expect(
      judgeDelivery({ ...order, lastReceivedAt: at('2026-12-19') }, today),
    ).toBe('LATE');
  });

  it('does not blame the supplier for the day a shortage was closed', () => {
    const order = {
      status: 'RECEIVED',
      expectedOn: '2026-12-18',
      lastReceivedAt: at('2026-12-18'),
      completedAt: at('2026-12-21'),
      shortageClosedAt: at('2026-12-21'),
    };
    expect(deliveredOn(order)).toBe('2026-12-18');
    expect(judgeDelivery(order, today)).toBe('ON_TIME');
  });

  it('judges open orders by today and skips ones without a date', () => {
    expect(
      judgeDelivery({ status: 'APPROVED', expectedOn: '2026-12-21' }, today),
    ).toBe('OVERDUE');
    expect(
      judgeDelivery({ status: 'PARTIALLY_RECEIVED', expectedOn: today }, today),
    ).toBe('WAITING');
    expect(
      judgeDelivery({ status: 'PENDING', expectedOn: '2026-12-01' }, today),
    ).toBeNull();
    expect(judgeDelivery({ status: 'RECEIVED' }, today)).toBeNull();
  });

  it('counts overdue orders as late and leaves waiting ones out', () => {
    expect(
      onTimeRecord(['ON_TIME', 'ON_TIME', 'OVERDUE', 'LATE', 'WAITING', null]),
    ).toEqual({ judged: 4, onTime: 2, percent: 50 });
    expect(onTimeRecord([null, 'WAITING']).percent).toBeNull();
  });
});

describe('zoneNeed', () => {
  const FRIDAY = '2026-12-25';
  const need = (
    usableQuantity: number,
    dailyUsage: number,
    extra: Partial<Parameters<typeof zoneNeed>[0]> = {},
  ) =>
    zoneNeed({
      usableQuantity,
      dailyUsage,
      pattern: null,
      today: FRIDAY,
      minimumStock: 0,
      ...extra,
    });

  it('leaves a zone with enough stock alone', () => {
    expect(need(25, 10)).toBeNull();
    expect(need(5, 0)).toBeNull();
    expect(need(6, 0, { minimumStock: 5 })).toBeNull();
  });

  it('suggests filling up for two days', () => {
    expect(need(6, 9)).toEqual({ daysLeft: 0.7, suggestedQuantity: 12 });
    expect(need(0, 9)).toEqual({ daysLeft: 0, suggestedQuantity: 18 });
  });

  it('asks for at least a day of use, and keeps small amounts exact', () => {
    expect(need(19, 10)?.suggestedQuantity).toBe(10);
    expect(need(0, 0.2)?.suggestedQuantity).toBe(0.4);
  });

  it('still reports an empty zone when nobody records its use', () => {
    expect(need(0, 0)).toEqual({ daysLeft: null, suggestedQuantity: null });
  });

  it('warns before a busy weekend, not before quiet days', () => {
    const pattern = [0.6, 0.6, 0.6, 0.6, 0.6, 2, 2];
    expect(need(22, 10, { pattern })).toEqual({
      daysLeft: 1.8,
      suggestedQuantity: 10,
    });
    expect(need(22, 10, { pattern, today: '2026-12-21' })).toBeNull();
  });

  it('warns at the minimum of the zone however slowly it is used', () => {
    expect(need(5, 0, { minimumStock: 5 })).toEqual({
      daysLeft: null,
      suggestedQuantity: null,
    });
    expect(need(2, 0, { minimumStock: 5 })?.suggestedQuantity).toBe(3);
    expect(need(5, 1, { minimumStock: 5 })).toEqual({
      daysLeft: 5,
      suggestedQuantity: 1,
    });
    expect(need(2, 1, { minimumStock: 8 })?.suggestedQuantity).toBe(7);
  });
});
