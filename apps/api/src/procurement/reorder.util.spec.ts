import { planReorder } from './reorder.util';

describe('planReorder', () => {
  const base = {
    onHand: 10,
    incoming: 0,
    dailyUsage: 5,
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
