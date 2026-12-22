import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supplierBillsApi } from '@/api/endpoints/supplierBills'
import { Button } from '@/components/Button'
import { LinkButton } from '@/components/LinkButton'
import { SectionCard } from '@/components/SectionCard'
import { useIngredientNames, useSuppliers } from '@/hooks/useMasterData'
import { formatShortDate } from '@/utils/calendarDate'
import { formatCurrency, formatNumber } from '@/utils/format'

const SHOWN = 3

/** Deliveries on credit that nobody recorded a bill for. */
export function UnbilledCard() {
  const [showAll, setShowAll] = useState(false)
  const { nameOf: supplierName } = useSuppliers()
  const { nameOf } = useIngredientNames()
  const { data } = useQuery({ queryKey: ['supplier-bills', 'unbilled'], queryFn: () => supplierBillsApi.unbilled() })
  if (!data || data.length === 0) {
    return null
  }
  return (
    <SectionCard title={`รับของแล้ว ยังไม่ได้ทำบิล ${formatNumber(data.length)} รายการ`} subtitle="เฉพาะ Supplier ที่ตั้งเครดิตไว้ ย้อนหลัง 90 วัน">
      <ul className="flex flex-col divide-y divide-slate-200/70">
        {(showAll ? data : data.slice(0, SHOWN)).map((row) => (
          <li key={row.receiptIds[0]} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0 flex-[1_1_16rem]">
              <p className="font-semibold text-text-primary">
                {supplierName(row.supplierId)} <span className="num">{formatCurrency(row.amount)}</span>
              </p>
              <p className="text-sm text-text-secondary">
                {row.invoiceNo ? `บิล ${row.invoiceNo} · ` : ''}รับ {formatShortDate(row.receivedOn)} · {nameOf(row.ingredientIds[0])}
                {row.ingredientIds.length > 1 ? ` และอีก ${row.ingredientIds.length - 1} รายการ` : ''}
              </p>
            </div>
            <LinkButton variant="secondary" to={`/purchasing/bills/new?supplierId=${row.supplierId}&receipt=${row.receiptIds[0]}`}>
              ทำบิล
            </LinkButton>
          </li>
        ))}
      </ul>
      {data.length > SHOWN && !showAll ? (
        <Button variant="secondary" onClick={() => setShowAll(true)}>
          ดูทั้งหมด {formatNumber(data.length)} รายการ
        </Button>
      ) : null}
    </SectionCard>
  )
}
