import { useEffect, useRef, useState } from 'react'
import { Camera, CameraOff } from 'lucide-react'
import { Button } from '@/components/Button'

/** The same code counts again only after it has left the picture for this long. */
const REPEAT_GAP_MS = 1200

function describeError(error: unknown): string {
  const name = error instanceof Error ? error.name : ''
  if (name === 'NotAllowedError') {
    return 'ยังไม่ได้อนุญาตให้ใช้กล้อง เปิดสิทธิ์กล้องของเว็บนี้ในเบราว์เซอร์ แล้วลองใหม่'
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'ไม่พบกล้องในเครื่องนี้ ใช้เครื่องยิงบาร์โค้ดหรือพิมพ์เลขด้านล่างแทน'
  }
  if (name === 'NotReadableError') {
    return 'กล้องถูกโปรแกรมอื่นใช้อยู่ ปิดโปรแกรมนั้นแล้วลองใหม่'
  }
  return 'เปิดกล้องไม่ได้ ใช้เครื่องยิงบาร์โค้ดหรือพิมพ์เลขด้านล่างแทน'
}

/** Reads barcodes from the phone's back camera. The reader library is loaded only when the camera is opened. */
export function BarcodeCamera({ onCode }: { onCode: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const onCodeRef = useRef(onCode)
  const [isOn, setIsOn] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    onCodeRef.current = onCode
  })

  useEffect(() => {
    const video = videoRef.current
    if (!isOn || !video) {
      return
    }
    let isStopped = false
    let stop: (() => void) | undefined
    let last = { code: '', seenAt: 0 }

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        // Browsers hide the camera from pages that are not served over https.
        throw new Error('no camera API')
      }
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
        import('@zxing/browser'),
        import('@zxing/library'),
      ])
      if (isStopped) {
        return
      }
      const hints = new Map([
        [
          DecodeHintType.POSSIBLE_FORMATS,
          [
            BarcodeFormat.EAN_13,
            BarcodeFormat.EAN_8,
            BarcodeFormat.UPC_A,
            BarcodeFormat.UPC_E,
            BarcodeFormat.CODE_128,
            BarcodeFormat.CODE_39,
            BarcodeFormat.ITF,
          ],
        ],
      ])
      const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120, delayBetweenScanSuccess: 120 })
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } } },
        video,
        (result) => {
          if (!result || isStopped) {
            return
          }
          const code = result.getText()
          const now = Date.now()
          const isRepeat = code === last.code && now - last.seenAt < REPEAT_GAP_MS
          last = { code, seenAt: now }
          if (!isRepeat) {
            navigator.vibrate?.(60)
            onCodeRef.current(code)
          }
        },
      )
      stop = () => controls.stop()
      if (isStopped) {
        stop()
      }
    }

    start().catch((startError: unknown) => {
      if (!isStopped) {
        setError(describeError(startError))
        setIsOn(false)
      }
    })
    return () => {
      isStopped = true
      stop?.()
    }
  }, [isOn])

  return (
    <div className="flex flex-col gap-2">
      <div className="relative flex h-52 items-center justify-center overflow-hidden rounded-2xl bg-slate-800">
        {isOn ? (
          <>
            <video ref={videoRef} muted playsInline className="absolute inset-0 size-full object-cover" aria-label="ภาพจากกล้อง" />
            <span className="pointer-events-none absolute inset-x-10 inset-y-8 rounded-2xl border-2 border-blue-400" aria-hidden />
            <button
              type="button"
              onClick={() => setIsOn(false)}
              className="absolute bottom-2 right-2 flex min-h-11 items-center gap-2 rounded-xl bg-slate-900/70 px-3 text-sm font-medium text-white"
            >
              <CameraOff className="size-4" />
              ปิดกล้อง
            </button>
          </>
        ) : (
          <Button
            size="lg"
            onClick={() => {
              setError(null)
              setIsOn(true)
            }}
          >
            <Camera className="size-5" />
            เปิดกล้องสแกน
          </Button>
        )}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}
