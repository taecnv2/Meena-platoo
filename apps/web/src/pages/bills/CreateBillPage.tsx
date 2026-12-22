import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supplierBillsApi, type PaymentDetails } from '@/api/endpoints/supplierBills'
import { Alert } from '@/components/Alert'
import { Button } from '@/components/Button'
import { ErrorState } from '@/components/ErrorState'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { SectionCard } from '@/components/SectionCard'
import { Select } from '@/components/Select'
import { PERMISSIONS } from '@/constants/permissions'
import { useIngredientNames, useSuppliers } from '@/hooks/useMasterData'
import { usePermission } from '@/hooks/usePermission'
import { useSaveAction } from '@/hooks/useSaveAction'
import { formatShortDate, today } from '@/utils/calendarDate'
import { formatCurrency } from '@/utils/format'
import { billErrors, billPayload, isPaymentValid, newPayment, parseAmount, round2, shownAmount, suggestBill, type BillForm } from './billForm'
import { BillFields } from './components/BillFields'
import { PaymentFields } from './components/PaymentFields'

const EMPTY = { dueOn: null, amount: null, remark: '' }

export function CreateBillPage() {
  const navigate = useNavigate()
  const canPay = usePermission(PERMISSIONS.PURCHASING_APPROVE)
  const [params] = useSearchParams()
  const [supplierId, setSupplierId] = useState(params.get('supplierId') ?? '')
  /** First receipt of each chosen delivery; null until someone changes what the link asked for. */
  const [chosenIds, setChosenIds] = useState<ReadonlySet<string> | null>(null)
  const [typed, setTyped] = useState<Partial<BillForm>>({})
  const [paid, setPaid] = useState<PaymentDetails | null>(null)
  const [isTried, setIsTried] = useState(false)
  const { rows: suppliers, byId } = useSuppliers()
  const { nameOf } = useIngredientNames()
  const { data: deliveries, isLoading, error, refetch } = useQuery({
    queryKey: ['supplier-bills', 'unbilled', supplierId],
    queryFn: () => supplierBillsApi.unbilled(supplierId),
    enabled: Boolean(supplierId),
  })

  const linked = params.get('receipt')
  const isChosen = (id: string) => (chosenIds ? chosenIds.has(id) : id === linked)
  const chosen = (deliveries ?? []).filter((row) => isChosen(row.receiptIds[0]))
  const creditDays = byId.get(supplierId)?.creditDays
  // The number and day noted on receiving are usually those on the bill.
  const form: BillForm = {
    ...EMPTY,
    invoiceNo: chosen.find((row) => row.invoiceNo)?.invoiceNo ?? '',
    billedOn: chosen[0]?.receivedOn ?? today(),
    ...typed,
  }
  const suggestion = suggestBill(form.billedOn, creditDays, chosen)
  const errors = billErrors(form, suggestion, today())
  const isValid = Boolean(supplierId) && !Object.values(errors).some(Boolean) && (!paid || isPaymentValid(paid))
  const difference = round2((parseAmount(shownAmount(form, suggestion)) ?? 0) - suggestion.amount)

  const { run, isSaving } = useSaveAction({
    action: () =>
      supplierBillsApi.create({
        ...billPayload(form, suggestion),
        supplierId,
        receiptIds: chosen.flatMap((row) => row.receiptIds),
        paid: paid ? { ...paid, reference: paid.reference?.trim() || undefined } : undefined,
      }),
    success: (bill) => `บันทึกบิล ${bill.code} แล้ว`,
    changed: ['billsChanged'],
    onSuccess: (bill) => navigate(`/purchasing/bills/${bill._id}`, { replace: true }),
  })

  const toggle = (id: string) => {
    const next = new Set(chosen.map((row) => row.receiptIds[0]))
    if (!next.delete(id)) {
      next.add(id)
    }
    setChosenIds(next)
  }
  const save = () => {
    setIsTried(true)
    if (isValid) {
      void run()
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <PageHeader title="บันทึกบิล" description="เลือกของที่รับแล้ว แล้วใส่ตัวเลขตามบิลของ Supplier" />

      <SectionCard title="Supplier และของในบิล">
        <Select
          label="Supplier"
          placeholder="เลือก Supplier"
          options={(suppliers ?? []).filter((row) => row.status === 'ACTIVE' || row._id === supplierId).map((row) => ({ value: row._id, label: row.name }))}
          value={supplierId}
          error={isTried && !supplierId ? 'เลือก Supplier' : undefined}
          onChange={(event) => {
            setSupplierId(event.target.value)
            setChosenIds(new Set())
            setTyped({})
          }}
        />
        {!supplierId ? null : isLoading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : (deliveries ?? []).length === 0 ? (
          <p className="text-sm text-text-secondary">ไม่มีของที่รอทำบิลใน 90 วัน ใส่ยอดเองได้ เช่น ค่าขนส่ง หรือค่าน้ำแข็ง</p>
        ) : (
          <ul className="flex flex-col divide-y divide-slate-200/70">
            {(deliveries ?? []).map((row) => (
              <li key={row.receiptIds[0]}>
                <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-primary"
                    checked={isChosen(row.receiptIds[0])}
                    onChange={() => toggle(row.receiptIds[0])}
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-medium">
                      รับ {formatShortDate(row.receivedOn)}
                      {row.invoiceNo ? ` · บิล ${row.invoiceNo}` : ''}
                    </span>
                    <span className="text-sm text-text-secondary">
                      {row.ingredientIds.slice(0, 3).map(nameOf).join(', ')}
                      {row.ingredientIds.length > 3 ? ` และอีก ${row.ingredientIds.length - 3} รายการ` : ''}
                    </span>
                  </span>
                  <span className="num font-semibold">{formatCurrency(row.amount)}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="ตัวเลขตามบิล">
        <BillFields
          form={form}
          suggestion={suggestion}
          errors={isTried ? errors : {}}
          dueHint={supplierId ? (typeof creditDays === 'number' ? `เครดิต ${creditDays} วัน แก้ได้` : 'Supplier นี้ยังไม่ได้ตั้งเครดิต') : undefined}
          onChange={(patch) => setTyped({ ...typed, ...patch })}
        />
        {chosen.length > 0 && !errors.amount && difference !== 0 ? (
          <Alert
            tone="warning"
            title={`ยอดบิล${difference > 0 ? 'มากกว่า' : 'น้อยกว่า'}ของที่รับ ${formatCurrency(Math.abs(difference))}`}
          >
            ของที่รับคิดเป็น {formatCurrency(suggestion.amount)} ถ้าต่างเพราะ VAT หรือค่าส่ง บันทึกได้เลย ถ้าไม่ใช่ ให้เช็คราคาและจำนวนกับ Supplier ก่อน
          </Alert>
        ) : null}
      </SectionCard>

      {canPay ? (
        <SectionCard title="การจ่ายเงิน">
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={paid !== null}
              onChange={(event) => setPaid(event.target.checked ? newPayment() : null)}
            />
            จ่ายเต็มจำนวนแล้ว
          </label>
          {paid ? <PaymentFields value={paid} onChange={setPaid} /> : null}
        </SectionCard>
      ) : null}

      <div className="flex justify-end">
        <Button isLoading={isSaving} onClick={save}>
          บันทึกบิล
        </Button>
      </div>
    </div>
  )
}
