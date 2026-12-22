import { orderProgress } from './order-progress.util';

const line = (
  orderedQuantity: number,
  receivedQuantity: number,
  unitCost = 10,
) => ({
  orderedQuantity,
  receivedQuantity,
  unitCost,
});

describe('orderProgress', () => {
  it('weighs lines by value, because quantities of different goods do not add up', () => {
    expect(orderProgress([line(10, 10, 90), line(100, 0, 1)])).toEqual({
      orderedValue: 1000,
      outstandingValue: 100,
      receivedPercent: 90,
    });
  });

  it('never rounds an unfinished order up to 100 or a started one down to 0', () => {
    expect(orderProgress([line(1000, 999)]).receivedPercent).toBe(99);
    expect(orderProgress([line(1000, 1)]).receivedPercent).toBe(1);
    expect(orderProgress([line(5, 5)]).receivedPercent).toBe(100);
    expect(orderProgress([line(5, 0)]).receivedPercent).toBe(0);
  });

  it('falls back to counting lines when nothing has a price', () => {
    expect(orderProgress([line(5, 5, 0), line(5, 0, 0)]).receivedPercent).toBe(
      50,
    );
  });
});
