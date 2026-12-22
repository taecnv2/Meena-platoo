import { buildOrderContent, type OrderDocument } from './purchase-order-pdf';

const order: OrderDocument = {
  code: 'PO-2026-0012',
  orderedAt: new Date('2026-12-22T18:30:00.000Z'),
  expectedOn: '2026-12-25',
  deliverTo: 'คลังกลาง',
  supplier: {
    name: 'ปลาสดแม่กลอง',
    contactName: 'พี่นก',
    phone: '081-000-0000',
    address: '',
  },
  lines: [
    { name: 'ปลาทู', quantity: 10.125, unit: 'กก.', unitCost: 120 },
    { name: 'โซดา', quantity: 3, unit: 'ลัง', unitCost: 199.5 },
  ],
};
const text = (document: OrderDocument) =>
  JSON.stringify(buildOrderContent(document));

it('says what to send, how much, at what price and the total', () => {
  const content = text(order);
  for (const part of [
    'PO-2026-0012',
    'ปลาสดแม่กลอง',
    'พี่นก',
    'คลังกลาง',
    '10.125',
    'ลัง',
    '1,215.00',
    '598.50',
    '1,813.50',
  ]) {
    expect(content).toContain(part);
  }
});

it('dates the order by the Thai day', () => {
  expect(text(order)).toContain('23 ธ.ค. 2569');
  expect(text(order)).toContain('25 ธ.ค. 2569');
});

it('leaves out what the supplier has no record of, and a missing delivery date', () => {
  expect(text(order)).not.toContain('ที่อยู่');
  expect(text({ ...order, expectedOn: null })).not.toContain('วันนัดส่ง');
});
