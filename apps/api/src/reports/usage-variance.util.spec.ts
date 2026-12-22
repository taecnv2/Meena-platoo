import {
  actualUsage,
  pickWindow,
  type VarianceMovement,
} from './usage-variance.util';

const count = (covers: string, quantity = 1) => ({
  countedAt: new Date(`${covers}T22:00:00+07:00`),
  covers,
  quantity,
  unit: 'KG',
});
const move = (
  movementType: VarianceMovement['movementType'],
  quantity: number,
  extra: Partial<VarianceMovement> = {},
): VarianceMovement => ({
  movementType,
  quantity,
  referenceType: 'MANUAL',
  reason: null,
  ...extra,
});

describe('pickWindow', () => {
  const dec14 = count('2026-12-14');
  const dec18 = count('2026-12-18');
  const dec21 = count('2026-12-21');

  it('compares the last count of the period with the one before it', () => {
    expect(
      pickWindow([dec14, dec18, dec21], '2026-12-15', '2026-12-21'),
    ).toEqual({ opening: dec14, closing: dec21 });
  });
  it('starts from the first count inside when there is none before', () => {
    expect(pickWindow([dec18, dec21], '2026-12-15', '2026-12-21')).toEqual({
      opening: dec18,
      closing: dec21,
    });
  });
  it('has no opening count when only one was ever made', () => {
    expect(pickWindow([dec21], '2026-12-15', '2026-12-21')?.opening).toBeNull();
  });
  it('cannot compare a period without a count', () => {
    expect(pickWindow([dec14], '2026-12-15', '2026-12-21')).toBeNull();
  });
});

describe('actualUsage', () => {
  it('is opening + received - waste - counted closing', () => {
    expect(
      actualUsage(1.4, 1, [move('TRANSFER_IN', 8), move('WASTE', 0.3)]),
    ).toMatchObject({ received: 8, waste: 0.3, actual: 8.1 });
  });
  it('ignores deductions from sales and count corrections', () => {
    expect(
      actualUsage(10, 4, [
        move('AUTO_DEDUCTION', 5),
        move('ADJUSTMENT_OUT', 1, { referenceType: 'STOCK_COUNT' }),
      ]).actual,
    ).toBe(6);
  });
  it('keeps kitchen use in, but takes staff meals and transfers out', () => {
    const parts = actualUsage(10, 2, [
      move('STOCK_OUT', 3, { reason: 'KITCHEN_USE' }),
      move('STOCK_OUT', 1, { reason: 'STAFF_MEAL' }),
      move('TRANSFER_OUT', 2),
    ]);
    expect(parts).toMatchObject({ otherOut: 3, actual: 5 });
  });
});
