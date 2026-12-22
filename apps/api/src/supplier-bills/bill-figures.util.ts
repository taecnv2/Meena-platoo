import { addDays, daysBetween } from '../common/utils/business-date.util';
import { round2 } from '../common/utils/number.util';

interface Entry {
  amount: number;
  cancelledAt: Date | null;
}

export interface BillFigures {
  paidAmount: number;
  creditAmount: number;
  outstanding: number;
}

/** Cancelled payments and credit notes stay on the bill for the record but count for nothing. */
export function billFigures(bill: {
  amount: number;
  payments: Entry[];
  creditNotes: Entry[];
}): BillFigures {
  const paidAmount = sumActive(bill.payments);
  const creditAmount = sumActive(bill.creditNotes);
  return {
    paidAmount,
    creditAmount,
    outstanding: round2(bill.amount - creditAmount - paidAmount),
  };
}

function sumActive(entries: Entry[]): number {
  return round2(
    entries
      .filter((entry) => !entry.cancelledAt)
      .reduce((sum, entry) => sum + entry.amount, 0),
  );
}

/** Bills due within this many days are "due soon". */
export const DUE_SOON_DAYS = 7;

/** The morning notice looks this far ahead, so there is time to prepare the money. */
const REMIND_BEFORE_DAYS = 1;
const DAILY_REMINDERS = 3;

/** The day before, the day itself and the next three; after that once a week. */
export function shouldRemindBill(dueOn: string, today: string): boolean {
  const overdueDays = daysBetween(dueOn, today);
  if (overdueDays < -REMIND_BEFORE_DAYS) {
    return false;
  }
  return overdueDays <= DAILY_REMINDERS || overdueDays % 7 === 0;
}

export function dueSoonLimit(today: string): string {
  return addDays(today, DUE_SOON_DAYS);
}

export interface Receipt {
  id: string;
  supplierId: string;
  ingredientId: string;
  invoiceNo: string | null;
  /** 'YYYY-MM-DD' */
  receivedOn: string;
  amount: number;
}

export interface UnbilledDelivery {
  supplierId: string;
  invoiceNo: string | null;
  receivedOn: string;
  receiptIds: string[];
  ingredientIds: string[];
  amount: number;
}

/** One delivery per supplier's bill number; without a number, per supplier and day. */
export function groupDeliveries(receipts: Receipt[]): UnbilledDelivery[] {
  const groups = new Map<string, UnbilledDelivery>();
  for (const receipt of receipts) {
    const key = JSON.stringify([
      receipt.supplierId,
      receipt.invoiceNo,
      receipt.invoiceNo ? null : receipt.receivedOn,
    ]);
    const group = groups.get(key) ?? {
      supplierId: receipt.supplierId,
      invoiceNo: receipt.invoiceNo,
      receivedOn: receipt.receivedOn,
      receiptIds: [],
      ingredientIds: [],
      amount: 0,
    };
    group.receiptIds.push(receipt.id);
    if (!group.ingredientIds.includes(receipt.ingredientId)) {
      group.ingredientIds.push(receipt.ingredientId);
    }
    group.amount = round2(group.amount + receipt.amount);
    if (receipt.receivedOn < group.receivedOn) {
      group.receivedOn = receipt.receivedOn;
    }
    groups.set(key, group);
  }
  return (
    [...groups.values()]
      // Free goods need no bill.
      .filter((group) => group.amount > 0)
      .sort((a, b) => a.receivedOn.localeCompare(b.receivedOn))
  );
}
