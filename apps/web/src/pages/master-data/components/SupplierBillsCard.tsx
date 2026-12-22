import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { supplierBillsApi } from '@/api/endpoints/supplierBills'
import { CompactTable } from '@/components/CompactTable'
import { SectionCard } from '@/components/SectionCard'
import { formatShortDate, today } from '@/utils/calendarDate'
import { formatCurrency, formatNumber } from '@/utils/format'

const SHOWN = 5

/** What the restaurant still owes this supplier, the earliest due first. */
export function SupplierBillsCard({ supplierId }: { supplierId: string }) {
  const filter = { view: 'OPEN' as const, supplierId }
  const { data } = useQuery({
    queryKey: ['supplier-bills', 'list', filter],
    queryFn: () => supplierBillsApi.list(filter),
  })
  if (!data || data.length === 0) {
    return null
  }
  return (
    <SectionCard
      title="บิลค้างจ่าย"
      subtitle={`${formatNumber(data.length)} ใบ รวม ${formatCurrency(data.reduce((sum, bill) => sum + bill.outstanding, 0))}`}
      link={{ to: `/purchasing/bills?supplierId=${supplierId}`, label: 'ดูทั้งหมด' }}
    >
      <CompactTable
        stackOnPhone
        rows={data.slice(0, SHOWN)}
        rowKey={(row) => row._id}
        emptyMessage="ไม่มีบิลค้างจ่าย"
        columns={[
          {
            key: 'bill',
            header: 'บิล',
            render: (row) => (
              <Link to={`/purchasing/bills/${row._id}`} className="font-medium text-primary hover:underline">
                {row.invoiceNo ?? row.code}
              </Link>
            ),
          },
          {
            key: 'due',
            header: 'ครบกำหนด',
            render: (row) => <span className={row.dueOn < today() ? 'font-semibold text-red-700' : undefined}>{formatShortDate(row.dueOn)}</span>,
          },
          { key: 'outstanding', header: 'ค้างจ่าย', isNumber: true, render: (row) => <b>{formatCurrency(row.outstanding)}</b> },
        ]}
      />
    </SectionCard>
  )
}
