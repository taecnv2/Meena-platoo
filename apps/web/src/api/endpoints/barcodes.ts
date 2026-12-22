import { axiosClient } from '../axiosClient'

/** One scan of `code` = one `unitId` of the ingredient. */
export interface IngredientBarcode {
  _id: string
  code: string
  ingredientId: string
  unitId: string
}

export const barcodesApi = {
  list: () => axiosClient.get<IngredientBarcode[]>('/barcodes').then((response) => response.data),
  create: (payload: Omit<IngredientBarcode, '_id'>) =>
    axiosClient.post<IngredientBarcode>('/barcodes', payload).then((response) => response.data),
  remove: (id: string) => axiosClient.delete(`/barcodes/${id}`).then(() => undefined),
}
