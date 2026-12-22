const MAX_SIDE = 1280
const QUALITIES = [0.75, 0.6, 0.45]
/** Data URL length; about 200 KB of picture. */
const TARGET_LENGTH = 270_000

/** Makes a phone photo small enough to send over the shop's wifi, as a JPEG data URL. */
export async function shrinkPhoto(file: File): Promise<string> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('เปิดรูปนี้ไม่ได้ กรุณาถ่ายใหม่หรือเลือกรูป JPG หรือ PNG')
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('เครื่องนี้ย่อรูปไม่ได้ กรุณาส่งโดยไม่แนบรูป')
  }
  // Transparent PNGs would otherwise turn black.
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  let result = ''
  for (const quality of QUALITIES) {
    result = canvas.toDataURL('image/jpeg', quality)
    if (result.length <= TARGET_LENGTH) {
      break
    }
  }
  return result
}
