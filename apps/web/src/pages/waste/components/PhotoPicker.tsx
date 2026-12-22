import { useRef, useState } from 'react'
import { Camera, Trash2 } from 'lucide-react'
import { shrinkPhoto } from '@/utils/photo'

interface PhotoPickerProps {
  /** Data URL of the picture taken, null without one. */
  value: string | null
  onChange: (value: string | null) => void
}

/** Takes or picks one photo. Phones offer the camera for an image field by themselves. */
export function PhotoPicker({ value, onChange }: PhotoPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [isWorking, setIsWorking] = useState(false)

  const pick = async (file: File | undefined) => {
    if (!file) {
      return
    }
    setIsWorking(true)
    setError(null)
    try {
      onChange(await shrinkPhoto(file))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'ใช้รูปนี้ไม่ได้ กรุณาถ่ายใหม่')
    } finally {
      setIsWorking(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-label="รูปของที่เสีย"
        onChange={(event) => {
          void pick(event.target.files?.[0])
          // The same file can be picked again after removing it.
          event.target.value = ''
        }}
      />
      {value ? (
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-100">
          <img src={value} alt="รูปของที่เสียที่จะส่ง" className="max-h-72 w-full object-contain" />
          <button
            type="button"
            onClick={() => onChange(null)}
            className="absolute top-2 right-2 flex h-11 items-center gap-1.5 rounded-xl bg-white/95 px-3 text-sm font-semibold text-danger shadow"
          >
            <Trash2 className="size-4" /> ลบรูป
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={isWorking}
          onClick={() => inputRef.current?.click()}
          className="flex min-h-36 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-400/70 bg-white/60 font-semibold text-text-primary transition-colors hover:border-primary hover:bg-white"
        >
          <Camera className="size-7 text-primary" />
          {isWorking ? 'กำลังเตรียมรูป...' : 'แตะเพื่อถ่ายรูปของที่เสีย'}
        </button>
      )}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}
