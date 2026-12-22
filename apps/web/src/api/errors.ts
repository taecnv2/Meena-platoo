import { AxiosError } from 'axios'

interface ApiErrorBody {
  statusCode: number
  message: string | string[]
  error: string
}

export function getErrorMessage(error: unknown, fallback = 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง'): string {
  if (error instanceof AxiosError) {
    if (!error.response) {
      // No reply at all: offline, server down or blocked -- axios says "Network Error" in English.
      return error.code === AxiosError.ECONNABORTED ? 'เซิร์ฟเวอร์ตอบช้าเกินไป' : 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้'
    }
    if (error.response.status === 429) {
      // Sent by the hosting layer, not the API, with a body that is not ours (rateLimit.ts).
      return 'ระบบมีผู้ใช้งานหนาแน่นชั่วคราว กรุณารอสักครู่แล้วลองใหม่อีกครั้ง'
    }
    const body = error.response?.data as ApiErrorBody | undefined
    if (body?.message) {
      return Array.isArray(body.message) ? body.message.join(', ') : body.message
    }
    if (error.message) {
      return error.message
    }
  }
  if (error instanceof Error) {
    return error.message
  }
  return fallback
}
