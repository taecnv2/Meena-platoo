import { useEffect, useState } from 'react'

/** A normal reply comes well within this; longer means the hosting is starting the API up. */
const SHOW_AFTER_MS = 5000

/** Explains a long wait. Render it only while waiting for sign-in or the session check. */
export function ServerWakingNotice() {
  const [isSlow, setIsSlow] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setIsSlow(true), SHOW_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <p role="status" className="text-center text-sm text-text-secondary">
      {isSlow ? 'ระบบกำลังเริ่มทำงาน อาจใช้เวลาประมาณ 1 นาที ไม่ต้องปิดหน้านี้' : null}
    </p>
  )
}
