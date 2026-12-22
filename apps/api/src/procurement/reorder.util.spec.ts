import { planReorder } from './reorder.util';

describe('planReorder', () => {
  const base = {
    onHand: 10,
    incoming: 0,
    dailyUsage: 5,
    pattern: null,
    today: '2026-12-21',
    minimumStock: 0,
    leadTimeDays: 1,
    shelfLifeDays: null,
    days: 7,
    packFactor: 1,
  };

  it('covers the wanted days plus the delivery time', () => {
    expect(planReorder(base)).toEqual({
      quantity: 30,
      daysLeft: 2,
      expectedUsage: 40,
      isUrgent: true,
      isCappedByShelfLife: false,
    });
  });

  it('counts goods on the way and rounds up to whole packs', () => {
    expect(planReorder({ ...base, incoming: 5, packFactor: 12 }).quantity).toBe(
      3,
    );
  });

  it('never orders more than can be used before it expires', () => {
    expect(planReorder({ ...base, shelfLifeDays: 4 })).toMatchObject({
      quantity: 10,
      isCappedByShelfLife: true,
    });
  });

  it('fills up to the minimum when there is no usage history', () => {
    expect(
      planReorder({ ...base, dailyUsage: 0, onHand: 2, minimumStock: 6 }),
    ).toMatchObject({ quantity: 4, daysLeft: null, isUrgent: true });
  });

  it('orders for the weekend when the weekend is coming', () => {
    const pattern = [0.6, 0.6, 0.6, 0.6, 0.6, 2, 2];
    const order = (today: string) =>
      planReorder({ ...base, onHand: 9, pattern, days: 3, today });
    // Monday to Thursday uses 12, Friday to Monday 26.
    expect(order('2026-12-21')).toMatchObject({
      quantity: 3,
      expectedUsage: 12,
      daysLeft: 3,
    });
    expect(order('2026-12-25')).toMatchObject({
      quantity: 17,
      expectedUsage: 26,
      daysLeft: 1,
      isUrgent: true,
    });
  });

  it('orders nothing when stock is enough', () => {
    expect(planReorder({ ...base, onHand: 60 })).toMatchObject({
      quantity: 0,
      isUrgent: false,
    });
  });

  it('keeps tiny needs of loose goods small', () => {
    expect(planReorder({ ...base, dailyUsage: 0.02, onHand: 0 }).quantity).toBe(
      0.2,
    );
  });
});
