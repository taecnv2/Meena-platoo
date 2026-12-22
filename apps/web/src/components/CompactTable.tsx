import type { ReactNode } from 'react'
import { cn } from '@/utils/cn'

interface CompactColumn<T> {
  key: string
  header: string
  render: (row: T) => ReactNode
  isNumber?: boolean
}

interface CompactTableProps<T> {
  columns: Array<CompactColumn<T>>
  rows: T[]
  rowKey: (row: T) => string
  emptyMessage: string
  /** More than three columns don't fit a phone: list each row's values under its name there. */
  stackOnPhone?: boolean
}

/** A small table inside a card. Use DataTable for a page's main list. */
export function CompactTable<T>({ columns, rows, rowKey, emptyMessage, stackOnPhone = false }: CompactTableProps<T>) {
  if (rows.length === 0) {
    return <p className="rounded-xl bg-white/60 px-4 py-6 text-center text-sm text-text-secondary">{emptyMessage}</p>
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200/70 bg-white/60 px-3">
      <table className={cn('w-full text-left text-sm', stackOnPhone && 'table-stack')}>
        <thead className="text-text-secondary">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn('py-2.5 pr-3 font-semibold last:pr-0', column.isNumber && 'pr-5 text-right')}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200/60 border-t border-slate-200/70">
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((column) => (
                <td
                  key={column.key}
                  data-label={column.header}
                  className={cn('py-2.5 pr-3 align-middle last:pr-0', column.isNumber && 'num pr-5 text-right')}
                >
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
