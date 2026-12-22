import { useState } from 'react'
import type { DefaultValues, FieldValues, UseFormReturn } from 'react-hook-form'
import type { DataEvent } from '@/api/invalidation'
import { useSaveAction } from './useSaveAction'

interface CrudEditorOptions<T extends { _id: string }, V extends FieldValues> {
  form: UseFormReturn<V>
  emptyValues: DefaultValues<V>
  toValues: (row: T) => DefaultValues<V>
  create: (values: V) => Promise<unknown>
  update: (row: T, values: V) => Promise<unknown>
  changed: DataEvent
  createdMessage: string
}

/** The add/edit dialog of a master-data page; pair it with <FormModal>. */
export function useCrudEditor<T extends { _id: string }, V extends FieldValues>({
  form,
  emptyValues,
  toValues,
  create,
  update,
  changed,
  createdMessage,
}: CrudEditorOptions<T, V>) {
  /** The row being edited, 'new' while adding, null while closed. */
  const [editing, setEditing] = useState<T | 'new' | null>(null)
  const row = editing === 'new' ? null : editing
  const close = () => setEditing(null)
  const { run } = useSaveAction({
    action: (values: V) => (row ? update(row, values) : create(values)),
    success: editing === 'new' ? createdMessage : 'บันทึกการแก้ไขสำเร็จ',
    changed: [changed],
    onSuccess: close,
  })
  return {
    isOpen: editing !== null,
    row,
    isNew: editing === 'new',
    close,
    openCreate: () => {
      form.reset(emptyValues)
      setEditing('new')
    },
    openEdit: (target: T) => {
      form.reset(toValues(target))
      setEditing(target)
    },
    submit: form.handleSubmit(async (values) => {
      await run(values)
    }),
  }
}
