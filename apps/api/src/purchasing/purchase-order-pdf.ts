import type { Content } from 'pdfmake/interfaces';
import { formatExportDate } from '../export/format.util';
import {
  BRAND_BLUE,
  renderPdf,
  tableLayout,
  TEXT_SECONDARY,
} from '../export/pdf.util';

/** Everything the supplier is shown. The order's remark stays in the restaurant. */
export interface OrderDocument {
  code: string;
  orderedAt: Date;
  /** 'YYYY-MM-DD' */
  expectedOn: string | null;
  deliverTo: string;
  supplier: {
    name: string;
    contactName: string;
    phone: string;
    address: string;
  };
  /** In the ordered unit (ลัง, กก. ...). */
  lines: Array<{
    name: string;
    quantity: number;
    unit: string;
    unitCost: number;
  }>;
}

const quantityFormat = new Intl.NumberFormat('th-TH', {
  maximumFractionDigits: 4,
});
const moneyFormat = new Intl.NumberFormat('th-TH', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function buildOrderContent(order: OrderDocument): Content[] {
  const { supplier } = order;
  const total = order.lines.reduce(
    (sum, line) => sum + line.quantity * line.unitCost,
    0,
  );
  return [
    { text: 'มีนาปลาทู (Meena Platoo)', color: BRAND_BLUE, bold: true },
    { text: 'ใบสั่งซื้อ', fontSize: 20, bold: true, margin: [0, 8, 0, 10] },
    {
      columns: [
        {
          stack: [
            ...field('ผู้ขาย', supplier.name),
            ...field('ผู้ติดต่อ', supplier.contactName),
            ...field('โทร', supplier.phone),
            ...field('ที่อยู่', supplier.address),
          ],
        },
        {
          stack: [
            ...field('เลขที่', order.code),
            ...field('วันที่สั่ง', formatExportDate(order.orderedAt)),
            ...field(
              'วันนัดส่ง',
              order.expectedOn && formatExportDate(order.expectedOn),
            ),
            ...field('ส่งที่', order.deliverTo),
          ],
        },
      ],
      columnGap: 24,
      margin: [0, 0, 0, 14],
    },
    {
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [20, '*', 60, 60, 80, 80],
        body: [
          [
            head('#'),
            head('รายการ'),
            head('จำนวน', 'right'),
            head('หน่วย'),
            head('ราคา/หน่วย', 'right'),
            head('รวม (บาท)', 'right'),
          ],
          ...order.lines.map((line, index) => [
            String(index + 1),
            line.name,
            right(quantityFormat.format(line.quantity)),
            line.unit,
            right(moneyFormat.format(line.unitCost)),
            right(moneyFormat.format(line.quantity * line.unitCost)),
          ]),
        ],
      },
      layout: tableLayout,
    },
    {
      text: `รวมทั้งสิ้น ${moneyFormat.format(total)} บาท`,
      fontSize: 13,
      bold: true,
      alignment: 'right',
      margin: [0, 12, 0, 0],
    },
  ];
}

export function buildOrderPdf(order: OrderDocument): Promise<Buffer> {
  return renderPdf({
    pageSize: 'A4',
    pageMargins: [36, 36, 36, 44],
    defaultStyle: { font: 'Sarabun', fontSize: 11 },
    info: { title: `ใบสั่งซื้อ ${order.code}` },
    content: buildOrderContent(order),
    footer: (page: number, pages: number) => ({
      text: `${order.code} · หน้า ${page} / ${pages}`,
      fontSize: 9,
      color: TEXT_SECONDARY,
      alignment: 'right',
      margin: [36, 8, 36, 0],
    }),
  });
}

function field(label: string, value: string | null): Content[] {
  return value
    ? [{ text: [{ text: `${label}: `, color: TEXT_SECONDARY }, value] }]
    : [];
}

function head(text: string, alignment: 'left' | 'right' = 'left') {
  return { text, bold: true, alignment };
}

function right(text: string) {
  return { text, alignment: 'right' as const };
}
