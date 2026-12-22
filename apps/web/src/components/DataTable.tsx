import type { ReactNode } from 'react'
import { EmptyState } from './EmptyState'
import { LoadingState } from './LoadingState'
import { ErrorState } from './ErrorState'
import { cn } from '@/utils/cn'

export interface DataTableColumn<T> {
  key: string
  header: string
  render: (row: T) => ReactNode
  className?: string
}

interface DataTableProps<T> {
  columns: Array<DataTableColumn<T>>
  rows: T[]
  rowKey: (row: T) => string
  emptyMessage?: string
  isLoading?: boolean
  /** The query's error: shown with a retry button instead of the empty message. */
  error?: unknown
  onRetry?: () => void
}

export function DataTable<T>({ columns, rows, rowKey, emptyMessage = 'ไม่มีข้อมูล', isLoading, error, onRetry }: DataTableProps<T>) {
  if (isLoading) {
    return <LoadingState />
  }
  if (error && rows.length === 0) {
    return <ErrorState error={error} onRetry={onRetry} />
  }
  if (rows.length === 0) {
    return <EmptyState title={emptyMessage} />
  }

  return (
    <>
      <div className="glass hidden overflow-x-auto rounded-2xl sm:block print:border print:border-border print:bg-white print:shadow-none">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="sticky top-0 z-10 bg-slate-50/80 text-text-secondary backdrop-blur">
            <tr>
              {columns.map((column) => (
                <th key={column.key} scope="col" className="border-b border-slate-200/80 px-4 py-3 font-semibold">
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/60">
            {rows.map((row) => (
              <tr key={rowKey(row)} className="transition-colors hover:bg-primary/[0.04]">
                {columns.map((column) => (
                  <td key={column.key} className={cn('px-4 py-3 align-middle', column.className)}>
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-3 sm:hidden">
        {rows.map((row) => (
          <div key={rowKey(row)} className="glass rounded-2xl p-4">
            {columns.map((column) =>
              column.header ? (
                <div key={column.key} className="flex items-center justify-between gap-3 py-1 text-sm first:pt-0 last:pb-0">
                  <span className="shrink-0 text-text-secondary">{column.header}</span>
                  <span className="text-right font-medium text-text-primary">{column.render(row)}</span>
                </div>
              ) : (
                // Unlabelled column = row actions: give them their own full-width strip.
                <div key={column.key} className="mt-2 flex justify-end border-t border-slate-200/70 pt-2 text-sm empty:hidden">
                  {column.render(row)}
                </div>
              ),
            )}
          </div>
        ))}
      </div>
    </>
  )
}
