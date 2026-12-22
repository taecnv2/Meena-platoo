import { expect, it } from 'vitest'
import { changedFields } from './ingredientForm'

it('sends only what was edited, so a cost averaged by a receipt meanwhile is not put back', () => {
  const values = { name: 'ปลาทูแม่กลอง', defaultCost: 20, tags: ['สด'], unitConversions: [] }
  expect(changedFields(values, { name: true, defaultCost: false, tags: undefined })).toEqual({ name: 'ปลาทูแม่กลอง' })
  // React Hook Form marks a changed list with one entry per row.
  expect(changedFields(values, { unitConversions: [{ factor: true }] })).toEqual({ unitConversions: [] })
})
