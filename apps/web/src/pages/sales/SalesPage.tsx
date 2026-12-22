import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FileUp } from 'lucide-react'
import { salesApi, type SellableItem } from '@/api/endpoints/sales'
import { Alert } from '@/components/Alert'
import { Button } from '@/components/Button'
import { Card, CardBody } from '@/components/Card'
import { ExcelExportButton } from '@/components/ExcelExportButton'
import { Input } from '@/components/Input'
import { LinkButton } from '@/components/LinkButton'
import { PageHeader } from '@/components/PageHeader'
import { Select } from '@/components/Select'
import { useToast } from '@/components/Toast'
import { PERMISSIONS } from '@/constants/permissions'
import { usePermission } from '@/hooks/usePermission'
import { addDays, today } from '@/utils/calendarDate'
import { type ExcelColumn, readSpreadsheet } from '@/utils/excel'
import { formatNumber } from '@/utils/format'
import { SalesReview } from './components/SalesReview'
import { dateFromFileName, readSalesSheet, type SalesSheet, toSalesLines } from './components/salesSheet'
import { RecordedDays } from './components/RecordedDays'

/** Headers of the columns picked last time, so a till with odd headers is only set up once. */
const COLUMNS_KEY = 'meena.sales.columns'
const COLUMN_FIELDS = ['name', 'quantity', 'amount'] as const
type ColumnField = (typeof COLUMN_FIELDS)[number]
type ColumnChoice = Record<ColumnField, number | null>

const TEMPLATE_COLUMNS: Array<ExcelColumn<SellableItem>> = [
  { header: 'ชื่อเมนู', value: (row) => row.name, width: 36 },
  { header: 'จำนวน', value: () => null, width: 12 },
  { header: 'ยอดเงิน', value: () => null, width: 14 },
]
const TEMPLATE_EXAMPLE: SellableItem[] = [{ name: 'ใส่ชื่อเมนูในคอลัมน์นี้', price: 0, kind: 'RECIPE' }]

interface LoadedFile {
  fileName: string
  sheet: SalesSheet
  columns: ColumnChoice
}

function rememberedColumns(headers: string[]): Partial<ColumnChoice> {
  try {
    const saved = JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? '{}') as Partial<Record<ColumnField, string>>
    return Object.fromEntries(
      COLUMN_FIELDS.flatMap((field) => {
        const index = saved[field] ? headers.indexOf(saved[field]) : -1
        return index >= 0 ? [[field, index]] : []
      }),
    )
  } catch {
    return {}
  }
}

export function SalesPage() {
  const canCreate = usePermission(PERMISSIONS.SALES_CREATE)
  const toast = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<LoadedFile | null>(null)
  const [date, setDate] = useState(() => addDays(today(), -1))
  const { data: items } = useQuery({ queryKey: ['sales', 'items'], queryFn: salesApi.items, enabled: canCreate })

  const load = async (picked: File | undefined) => {
    if (!picked) {
      return
    }
    try {
      const rows = await readSpreadsheet(picked)
      if (rows.length === 0) {
        toast.show('error', 'ไฟล์นี้ไม่มีข้อมูล')
        return
      }
      const { sheet, columns } = readSalesSheet(rows)
      setFile({ fileName: picked.name, sheet, columns: { ...columns, ...rememberedColumns(sheet.headers) } })
      setDate(dateFromFileName(picked.name) ?? addDays(today(), -1))
    } catch {
      toast.show('error', 'อ่านไฟล์ไม่ได้ ใช้ไฟล์ .xlsx หรือ .csv (ไฟล์ .xls ให้เปิดแล้วบันทึกเป็น .xlsx ก่อน)')
    }
  }

  const setColumn = (field: ColumnField, value: string) => {
    if (!file) {
      return
    }
    const columns = { ...file.columns, [field]: value === '' ? null : Number(value) }
    setFile({ ...file, columns })
    localStorage.setItem(
      COLUMNS_KEY,
      JSON.stringify(
        Object.fromEntries(COLUMN_FIELDS.flatMap((key) => (columns[key] === null ? [] : [[key, file.sheet.headers[columns[key]]]]))),
      ),
    )
  }

  const parsed =
    file && file.columns.name !== null && file.columns.quantity !== null
      ? toSalesLines(file.sheet, { name: file.columns.name, quantity: file.columns.quantity, amount: file.columns.amount })
      : null
  const columnOptions = (file?.sheet.headers ?? []).map((header, index) => ({ value: String(index), label: header }))

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={canCreate ? 'นำเข้ายอดขายเพื่อตัดสต๊อก' : 'ยอดขายที่บันทึกแล้ว'}
        description={canCreate ? 'ใช้ไฟล์สรุปยอดขายจากเครื่องขายหน้าร้าน ตรวจก่อน สต๊อกยังไม่เปลี่ยนจนกว่าจะกดยืนยัน' : undefined}
      />

      {canCreate ? (
        <>
          <Card>
            <CardBody className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-words font-semibold text-text-primary">{file ? file.fileName : 'เลือกไฟล์ยอดขายของวันนั้น'}</p>
                  <p className="text-sm text-text-secondary">
                    {file ? 'ระบบกันไม่ให้บันทึกวันเดียวกันซ้ำ' : 'ไฟล์ .xlsx หรือ .csv ที่มีชื่อเมนูและจำนวน ยอดเงินมีหรือไม่มีก็ได้'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={inputRef}
                    type="file"
                    accept=".xlsx,.csv"
                    className="sr-only"
                    aria-label="ไฟล์ยอดขาย"
                    tabIndex={-1}
                    onChange={(event) => {
                      void load(event.target.files?.[0])
                      // The same file can be picked again after it was fixed.
                      event.target.value = ''
                    }}
                  />
                  <Button variant={file ? 'secondary' : 'primary'} onClick={() => inputRef.current?.click()}>
                    <FileUp className="size-4" />
                    {file ? 'เลือกไฟล์อื่น' : 'เลือกไฟล์'}
                  </Button>
                  <LinkButton to="/sales/manual" variant="secondary">
                    กรอกเอง
                  </LinkButton>
                  {!file ? (
                    <ExcelExportButton
                      fileName="แบบฟอร์มยอดขาย"
                      columns={TEMPLATE_COLUMNS}
                      rows={items?.length ? items : TEMPLATE_EXAMPLE}
                      label="แบบฟอร์มเปล่า"
                    />
                  ) : null}
                </div>
              </div>
              {file ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Input
                    id="sales-date"
                    label="ขายวันที่"
                    type="date"
                    max={today()}
                    value={date}
                    onChange={(event) => setDate(event.target.value)}
                  />
                  <Select
                    id="sales-column-name"
                    label="คอลัมน์ชื่อเมนู"
                    placeholder="เลือกคอลัมน์"
                    options={columnOptions}
                    value={file.columns.name === null ? '' : String(file.columns.name)}
                    onChange={(event) => setColumn('name', event.target.value)}
                  />
                  <Select
                    id="sales-column-quantity"
                    label="คอลัมน์จำนวนที่ขาย"
                    placeholder="เลือกคอลัมน์"
                    options={columnOptions}
                    value={file.columns.quantity === null ? '' : String(file.columns.quantity)}
                    onChange={(event) => setColumn('quantity', event.target.value)}
                  />
                  <Select
                    id="sales-column-amount"
                    label="คอลัมน์ยอดเงิน"
                    placeholder="ไม่มี (คิดจากราคาในสูตร)"
                    options={columnOptions}
                    value={file.columns.amount === null ? '' : String(file.columns.amount)}
                    onChange={(event) => setColumn('amount', event.target.value)}
                  />
                </div>
              ) : null}
            </CardBody>
          </Card>

          {file && !parsed ? (
            <Alert tone="warning" title="ยังหาคอลัมน์ไม่เจอ">
              <p>เลือกคอลัมน์ชื่อเมนูและจำนวนด้านบน เลือกครั้งเดียว ครั้งหน้าระบบจำให้</p>
            </Alert>
          ) : null}
          {parsed && parsed.skipped.length > 0 ? (
            <Alert title={`ข้าม ${formatNumber(parsed.skipped.length)} แถวที่ไม่มียอดขายหรืออ่านจำนวนไม่ได้`}>
              <p>{parsed.skipped.slice(0, 10).join(', ')}</p>
            </Alert>
          ) : null}
          {file && parsed && parsed.lines.length === 0 ? (
            <Alert tone="warning" title="ไม่พบรายการขายในไฟล์">
              <p>ตรวจว่าเลือกคอลัมน์จำนวนถูกต้อง</p>
            </Alert>
          ) : null}
          {file && parsed && parsed.lines.length > 0 && date ? (
            <SalesReview
              key={file.fileName}
              payload={{ date, source: 'FILE', fileName: file.fileName, lines: parsed.lines }}
              onRecorded={() => setFile(null)}
            />
          ) : null}
        </>
      ) : null}

      {!file ? <RecordedDays /> : null}
    </div>
  )
}
