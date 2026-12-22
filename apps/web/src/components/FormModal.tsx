import type { ReactNode } from 'react'
import type { FieldValues, UseFormReturn } from 'react-hook-form'
import { Button } from './Button'
import { Modal } from './Modal'

interface FormModalProps<V extends FieldValues> {
  /** From useCrudEditor. */
  editor: { isOpen: boolean; isNew: boolean; close: () => void; submit: () => Promise<void> }
  form: UseFormReturn<V>
  /** What is added or edited, e.g. "หน่วยนับ". */
  noun: string
  children: ReactNode
}

/** The dialog of an add/edit form: title, unsaved-changes question, fields and one save button. */
export function FormModal<V extends FieldValues>({ editor, form, noun, children }: FormModalProps<V>) {
  const { isDirty, isSubmitting } = form.formState
  return (
    <Modal isOpen={editor.isOpen} onClose={editor.close} isDirty={isDirty} title={`${editor.isNew ? 'เพิ่ม' : 'แก้ไข'}${noun}`}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void editor.submit()
        }}
        className="flex flex-col gap-4"
      >
        {children}
        <Button type="submit" isLoading={isSubmitting}>
          บันทึก
        </Button>
      </form>
    </Modal>
  )
}
