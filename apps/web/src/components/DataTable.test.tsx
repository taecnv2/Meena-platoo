// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DataTable } from './DataTable'

const rows = Array.from({ length: 120 }, (_, i) => ({ id: String(i), name: `ของ ${i}` }))
const columns = [{ key: 'name', header: 'ชื่อ', render: (row: (typeof rows)[number]) => <span data-testid="cell">{row.name}</span> }]
const cells = () => screen.getAllByTestId('cell').length

function screenIsWide(matches: boolean) {
  vi.stubGlobal('matchMedia', () => ({ matches, addEventListener: () => {}, removeEventListener: () => {} }))
}

describe('DataTable', () => {
  beforeEach(() => screenIsWide(true))
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('draws each row once, 50 at a time', () => {
    render(<DataTable columns={columns} rows={rows} rowKey={(row) => row.id} />)
    expect(cells()).toBe(50)
    fireEvent.click(screen.getByRole('button', { name: /แสดงเพิ่ม/ }))
    expect(cells()).toBe(100)
    fireEvent.click(screen.getByRole('button', { name: /แสดงเพิ่ม/ }))
    expect(cells()).toBe(120)
    expect(screen.queryByRole('button', { name: /แสดงเพิ่ม/ })).toBeNull()
  })

  it('shows cards instead of a table on a phone', () => {
    screenIsWide(false)
    render(<DataTable columns={columns} rows={rows.slice(0, 3)} rowKey={(row) => row.id} />)
    expect(screen.queryByRole('table')).toBeNull()
    expect(cells()).toBe(3)
  })

  it('prints the whole table, even from a phone', () => {
    screenIsWide(false)
    render(<DataTable columns={columns} rows={rows} rowKey={(row) => row.id} />)
    fireEvent(window, new Event('beforeprint'))
    expect(screen.getByRole('table')).toBeTruthy()
    expect(cells()).toBe(120)
    fireEvent(window, new Event('afterprint'))
    expect(cells()).toBe(50)
  })
})
