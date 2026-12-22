import { Component, Suspense, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { Button } from '@/components/Button'
import { LoadingState } from '@/components/LoadingState'

class PageErrorBoundary extends Component<{ path: string; children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidUpdate(previous: { path: string }) {
    if (this.state.hasError && previous.path !== this.props.path) {
      this.setState({ hasError: false })
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }
    return (
      <div className="flex flex-col items-center gap-3 py-20 text-center">
        <p className="text-lg font-semibold text-text-primary">เปิดหน้านี้ไม่สำเร็จ</p>
        <p className="text-sm text-text-secondary">ตรวจสอบอินเทอร์เน็ตแล้วโหลดหน้าใหม่อีกครั้ง</p>
        <Button onClick={() => window.location.reload()}>โหลดหน้าใหม่</Button>
      </div>
    )
  }
}

/** Holds a page while its file downloads, so the menu around it stays put; another page clears an error. */
export function PageBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return (
    <PageErrorBoundary path={pathname}>
      <Suspense fallback={<LoadingState />}>{children}</Suspense>
    </PageErrorBoundary>
  )
}
