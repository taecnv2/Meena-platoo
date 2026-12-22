import { type ReactNode, useState } from 'react'
import { ChevronDown, Trash2 } from 'lucide-react'
import { Input } from '@/components/Input'
import { PriceChange } from '@/components/PriceChange'
import { addDays, daysBetween, formatCalendarDate, today } from '@/utils/calendarDate'
import { cn } from '@/utils/cn'
import { formatCurrency, formatNumber, formatQuantity } from '@/utils/format'
import { toOptionalNumber } from '@/utils/ingredientFormat'
import { isBadAmount, type ReceiveLine } from '../receiveLines'

interface ExpiryFieldProps {
  id: string
  value: string
  shelfLifeDays: number | null
  error?: string
  onChange: (value: string) => void
}

/** Expiry date, already filled with the usual shelf life; one tap shortens it for goods that arrive less fresh. */
function ExpiryField({ id, value, shelfLifeDays, error, onChange }: ExpiryFieldProps) {
  const choices = shelfLifeDays
    ? [shelfLifeDays, shelfLifeDays - 2, shelfLifeDays - 4].filter((days, index) => index === 0 || days > 0)
    : []
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-primary-light/40 px-3 py-3 sm:flex-row sm:flex-wrap sm:items-end">
      <div className="sm:w-48">
        <Input
          id={`expiry-${id}`}
          label="วันหมดอายุ"
          type="date"
          min={today()}
          value={value}
          error={error}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {choices.map((days, index) => {
          const date = addDays(today(), days)
          return (
            <button
              key={days}
              type="button"
              aria-pressed={value === date}
              onClick={() => onChange(date)}
              className={cn(
                'min-h-11 rounded-full border px-4 text-sm font-medium transition-colors',
                value === date
                  ? 'border-primary bg-primary text-white'
                  : 'border-slate-300/80 bg-white/80 text-text-primary hover:bg-white',
              )}
            >
              {index === 0 ? `ปกติ ${days} วัน` : `${days} วัน`}
            </button>
          )
        })}
      </div>
      {value && !error ? (
        <span className="text-sm text-text-secondary sm:pb-3">
          {formatCalendarDate(value)} (อีก {formatNumber(daysBetween(today(), value))} วัน)
        </span>
      ) : null}
    </div>
  )
}

interface ReceiveLineRowProps {
  line: ReceiveLine
  name: string
  unitName: string
  lastCost: number | null
  total: number
  shelfLifeDays: number | null
  /** null = no expiry date needed. */
  expiresOn: string | null
  expiryError?: string
  quantityError?: string
  unitField: ReactNode
  onChange: (patch: Partial<ReceiveLine>) => void
  onRemove?: () => void
}

export function ReceiveLineRow({
  line,
  name,
  unitName,
  lastCost,
  total,
  shelfLifeDays,
  expiresOn,
  expiryError,
  quantityError,
  unitField,
  onChange,
  onRemove,
}: ReceiveLineRowProps) {
  const [isOpen, setIsOpen] = useState(false)
  const id = line.ingredientId
  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col">
          <span className="font-semibold text-text-primary">{name}</span>
          {line.ordered ? (
            <span className="text-sm text-text-secondary">ค้างรับ {formatQuantity(line.ordered.remaining, line.ordered.unitName)}</span>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          {!line.ordered ? (
            <button
              type="button"
              className="row-action text-text-secondary"
              aria-expanded={isOpen}
              onClick={() => setIsOpen((open) => !open)}
            >
              เพิ่มเติม <ChevronDown className={cn('size-4 transition-transform', isOpen && 'rotate-180')} />
            </button>
          ) : null}
          {onRemove ? (
            <button
              type="button"
              onClick={onRemove}
              aria-label={`ลบ ${name}`}
              className="flex size-11 items-center justify-center rounded-xl text-danger hover:bg-danger-light"
            >
              <Trash2 className="size-4" />
            </button>
          ) : null}
        </div>
      </div>
      <div
        className={cn(
          'grid grid-cols-2 items-start gap-3',
          unitField ? 'lg:grid-cols-[9rem_14rem_10rem_1fr_9rem]' : 'lg:grid-cols-[10rem_12rem_1fr_9rem]',
        )}
      >
        <Input
          id={`quantity-${id}`}
          label={line.ordered ? `รับจริง (${unitName})` : 'จำนวน'}
          type="number"
          min="0"
          step="any"
          value={line.quantity}
          error={quantityError}
          onChange={(event) => onChange({ quantity: event.target.value })}
        />
        {unitField}
        <Input
          id={`cost-${id}`}
          label={`ราคาต่อ${unitName || 'หน่วย'} (บาท)`}
          type="number"
          min="0"
          step="any"
          placeholder={line.ordered ? undefined : 'ไม่บังคับ'}
          value={line.unitCost}
          error={isBadAmount(line.unitCost) ? 'ต้องไม่ติดลบ' : undefined}
          onChange={(event) => onChange({ unitCost: event.target.value })}
        />
        <div className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-text-primary">เทียบครั้งก่อน</span>
          <div className="flex min-h-11 flex-wrap items-center gap-2">
            <span className="num text-text-secondary">{lastCost ? formatCurrency(lastCost) : 'ยังไม่เคยซื้อ'}</span>
            <PriceChange current={toOptionalNumber(line.unitCost)} previous={lastCost} />
          </div>
        </div>
        <div className="flex flex-col gap-1.5 text-sm lg:items-end lg:text-right">
          <span className="font-medium text-text-primary">รวม</span>
          <span className="num flex min-h-11 items-center font-semibold">{formatCurrency(total)}</span>
        </div>
      </div>
      {expiresOn !== null ? (
        <ExpiryField
          id={id}
          value={expiresOn}
          shelfLifeDays={shelfLifeDays}
          error={expiryError}
          onChange={(value) => onChange({ expiresOn: value })}
        />
      ) : null}
      {isOpen ? (
        <div className="grid grid-cols-1 gap-3 sm:max-w-xl sm:grid-cols-2">
          <Input
            id={`weight-${id}`}
            label="น้ำหนักรวม (กก.)"
            type="number"
            min="0"
            step="any"
            value={line.weight}
            error={isBadAmount(line.weight) ? 'ต้องไม่ติดลบ' : undefined}
            onChange={(event) => onChange({ weight: event.target.value })}
          />
          <Input id={`remark-${id}`} label="หมายเหตุ" value={line.remark} onChange={(event) => onChange({ remark: event.target.value })} />
        </div>
      ) : null}
    </li>
  )
}
