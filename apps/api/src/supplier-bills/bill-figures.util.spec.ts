import {
  billFigures,
  groupDeliveries,
  shouldRemindBill,
  type Receipt,
} from './bill-figures.util';

const entry = (amount: number, cancelled = false) => ({
  amount,
  cancelledAt: cancelled ? new Date() : null,
});

describe('billFigures', () => {
  it('takes payments and credit notes off, but not cancelled ones', () => {
    expect(
      billFigures({
        amount: 1000,
        payments: [entry(300), entry(500, true)],
        creditNotes: [entry(100.1), entry(50, true)],
      }),
    ).toEqual({ paidAmount: 300, creditAmount: 100.1, outstanding: 599.9 });
  });

  it('comes to exactly zero for satang amounts', () => {
    expect(
      billFigures({
        amount: 0.3,
        payments: [entry(0.1), entry(0.2)],
        creditNotes: [],
      }).outstanding,
    ).toBe(0);
  });
});

describe('shouldRemindBill', () => {
  it('starts the day before, then daily, then weekly', () => {
    const today = '2026-12-23';
    const reminded = [
      '2026-12-25',
      '2026-12-24',
      '2026-12-23',
      '2026-12-20',
      '2026-12-19',
      '2026-12-16',
      '2026-12-15',
      '2026-12-09',
    ].filter((dueOn) => shouldRemindBill(dueOn, today));
    expect(reminded).toEqual([
      '2026-12-24',
      '2026-12-23',
      '2026-12-20',
      '2026-12-16',
      '2026-12-09',
    ]);
  });
});

describe('groupDeliveries', () => {
  const receipt = (patch: Partial<Receipt>): Receipt => ({
    id: 'r',
    supplierId: 's1',
    ingredientId: 'i1',
    invoiceNo: null,
    receivedOn: '2026-12-20',
    amount: 100,
    ...patch,
  });

  it('groups by bill number, or by day without one, per supplier', () => {
    const groups = groupDeliveries([
      receipt({ id: 'a', invoiceNo: 'INV-1', receivedOn: '2026-12-21' }),
      receipt({ id: 'b', invoiceNo: 'INV-1', ingredientId: 'i2' }),
      receipt({ id: 'c' }),
      receipt({ id: 'd', receivedOn: '2026-12-22' }),
      receipt({ id: 'e', supplierId: 's2', invoiceNo: 'INV-1' }),
    ]);
    expect(groups.map((group) => group.receiptIds)).toEqual([
      ['a', 'b'],
      ['c'],
      ['e'],
      ['d'],
    ]);
    expect(groups[0]).toMatchObject({
      amount: 200,
      receivedOn: '2026-12-20',
      ingredientIds: ['i1', 'i2'],
    });
  });

  it('leaves out free goods', () => {
    expect(groupDeliveries([receipt({ amount: 0 })])).toEqual([]);
  });
});
