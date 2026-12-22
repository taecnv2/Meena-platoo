import { describe, expect, it } from 'vitest'
import { billErrors, billPayload, dueState, parseAmount, suggestBill, type BillForm } from './billForm'

const today = '2026-12-23'
const form = (patch: Partial<BillForm> = {}): BillForm => ({ invoiceNo: '', billedOn: today, dueOn: null, amount: null, remark: '', ...patch })
const delivery = (amount: number) => ({ supplierId: 's', invoiceNo: null, receivedOn: today, receiptIds: [], ingredientIds: [], amount })

describe('parseAmount', () => {
  it('reads baht and satang, with or without commas', () => {
    expect(['1,250.50', ' 80 ', '0.1'].map(parseAmount)).toEqual([1250.5, 80, 0.1])
  })
  it('refuses anything else', () => {
    expect(['', '0', '-5', '1.234', 'abc', '1e3'].map(parseAmount)).toEqual([null, null, null, null, null, null])
  })
})

describe('bill form', () => {
  it('suggests the due date from the credit days and the amount from the goods', () => {
    const suggestion = suggestBill(today, 30, [delivery(0.1), delivery(0.2)])
    expect(suggestion).toEqual({ dueOn: '2027-01-22', amount: 0.3 })
    expect(suggestBill(today, null, []).dueOn).toBe(today)
  })
  it('keeps what was typed over the suggestion', () => {
    const payload = billPayload(form({ amount: '1,070', dueOn: '2026-12-31', invoiceNo: ' A1 ' }), { dueOn: today, amount: 1000 })
    expect(payload).toEqual({ invoiceNo: 'A1', billedOn: today, dueOn: '2026-12-31', amount: 1070, remark: undefined })
  })
  it('explains what is missing', () => {
    const none = { dueOn: today, amount: 0 }
    expect(billErrors(form(), none, today).amount).toBeTruthy()
    expect(billErrors(form({ amount: '5' }), none, today)).toEqual({ billedOn: undefined, dueOn: undefined, amount: undefined })
    expect(billErrors(form({ amount: '5', dueOn: '2026-12-01' }), none, today).dueOn).toBeTruthy()
    expect(billErrors(form({ billedOn: '2026-12-24' }), none, today).billedOn).toBeTruthy()
    expect(billErrors(form({ amount: '' }), { dueOn: today, amount: 9 }, today).amount).toBeTruthy()
  })
})

describe('dueState', () => {
  it('says how long is left or how late it is', () => {
    const text = (dueOn: string) => dueState({ status: 'OPEN', dueOn }, today).text
    expect([text('2026-12-20'), text(today), text('2026-12-30')]).toEqual(['เลยกำหนด 3 วัน', 'ครบกำหนดวันนี้', 'อีก 7 วัน'])
    expect(dueState({ status: 'PAID', dueOn: '2026-01-01' }, today).color).toBe('success')
  })
})
