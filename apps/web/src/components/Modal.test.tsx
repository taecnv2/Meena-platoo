// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Modal } from './Modal'

afterEach(cleanup)

it.each([
  [true, 1],
  [false, 0],
])('isDismissable=%s: Escape closes it %i times', (isDismissable, times) => {
  const onClose = vi.fn()
  render(
    <Modal isOpen onClose={onClose} title="ทดสอบ" isDismissable={isDismissable}>
      เนื้อหา
    </Modal>,
  )
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(onClose).toHaveBeenCalledTimes(times)
  expect(screen.queryAllByLabelText('ปิด')).toHaveLength(times)
})

it.each([
  [true, 1],
  [false, 0],
])('isDismissable=%s: a tap outside closes it %i times', (isDismissable, times) => {
  const onClose = vi.fn()
  render(
    <Modal isOpen onClose={onClose} title="ทดสอบ" isDismissable={isDismissable}>
      เนื้อหา
    </Modal>,
  )
  fireEvent.click(screen.getByRole('dialog').parentElement!)
  expect(onClose).toHaveBeenCalledTimes(times)
})
