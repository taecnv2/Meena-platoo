import { useAccessibleZoneIds } from '@/hooks/useZoneAccess'
import { useSuppliers, useZones } from '@/hooks/useMasterData'
import { usePermission } from '@/hooks/usePermission'
import { PERMISSIONS } from '@/constants/permissions'
import type { DateRangeValue } from '@/utils/dateRange'
import { DateRangeFilter } from './DateRangeFilter'
import { ExportButton } from './ExportButton'
import { PageHeader } from './PageHeader'
import { Select } from './Select'

interface FilterValue {
  value: string
  onChange: (id: string) => void
}

interface ReportHeaderProps {
  title: string
  description: string
  /** Left out for users who may not export reports. */
  onExport?: (format: 'csv' | 'pdf') => Promise<void>
  range?: { value: DateRangeValue; onChange: (range: DateRangeValue) => void }
  zone?: FilterValue
  supplier?: FilterValue
}

/** Zones this user may filter a report by; the API refuses the others. */
export function ReportZoneSelect({ value, onChange }: FilterValue) {
  const { rows: zones } = useZones()
  const allowed = useAccessibleZoneIds()
  return (
    <Select
      label="โซน"
      placeholder={allowed ? 'ทุกโซนของฉัน' : 'ทุกโซน'}
      options={(zones ?? [])
        .filter((zone) => !allowed || allowed.includes(zone._id))
        .map((zone) => ({ value: zone._id, label: zone.name }))}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

function SupplierSelect({ value, onChange }: FilterValue) {
  const { rows: suppliers } = useSuppliers()
  return (
    <Select
      label="Supplier"
      placeholder="ทุก Supplier"
      options={(suppliers ?? []).map((supplier) => ({ value: supplier._id, label: supplier.name }))}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

/** Title, export button and filters: the top of every report page. */
export function ReportHeader({ title, description, onExport, range, zone, supplier }: ReportHeaderProps) {
  const canExport = usePermission(PERMISSIONS.REPORTS_EXPORT)
  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={canExport && onExport ? <ExportButton onExport={onExport} /> : undefined}
      />
      {range ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <DateRangeFilter value={range.value} onChange={range.onChange} className="max-w-lg" />
          {zone || supplier ? (
            <div className="sm:max-w-xs">
              {zone ? <ReportZoneSelect {...zone} /> : null}
              {supplier ? <SupplierSelect {...supplier} /> : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  )
}
