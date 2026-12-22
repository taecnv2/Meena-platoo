import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'

/** Opens the edit dialog for `?edit=<id>` (links from a detail page), once the rows are loaded. */
export function useEditParam<T extends { _id: string }>(rows: T[] | undefined, onEdit: (row: T) => void): void {
  const [params, setParams] = useSearchParams()
  const id = params.get('edit')
  const onEditRef = useRef(onEdit)
  useEffect(() => {
    onEditRef.current = onEdit
  })
  useEffect(() => {
    if (!id || !rows) {
      return
    }
    const row = rows.find((item) => item._id === id)
    if (row) {
      onEditRef.current(row)
    }
    // Removed at once, so a refresh or the back button doesn't open the dialog again.
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete('edit')
        return next
      },
      { replace: true },
    )
  }, [id, rows, setParams])
}
