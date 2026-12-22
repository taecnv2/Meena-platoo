import { useMemo, useState } from 'react'
import { authApi } from '@/api/endpoints/auth'
import type { NavItem } from '@/constants/nav'
import { useAuth } from '@/features/auth/AuthContext'
import { useSaveAction } from '@/hooks/useSaveAction'
import { movePin, openPins, togglePin } from './pinnedNav'

export interface PinnedNav {
  /** While editing, the unsaved choice. */
  pins: NavItem[]
  isEditing: boolean
  isSaving: boolean
  startEditing: () => void
  /** Leaves editing and saves what changed; safe to call when not editing. */
  finishEditing: () => void
  toggle: (path: string) => void
  move: (path: string, step: -1 | 1) => void
}

/** One person's pinned menu pages, shared by the sidebar and the phone tab bar. */
export function usePinnedNav(): PinnedNav {
  const { user, setPinnedNav } = useAuth()
  const [draft, setDraft] = useState<string[] | null>(null)
  const { run, isSaving } = useSaveAction({
    action: authApi.pinNav,
    success: 'บันทึกเมนูโปรดแล้ว',
    changed: [],
  })
  const saved = user?.pinnedNavPaths
  const pins = useMemo(() => openPins(draft ?? saved, user), [draft, saved, user])

  const finishEditing = () => {
    if (!draft || !user) {
      return
    }
    setDraft(null)
    const before = openPins(saved, user).map((item) => item.path)
    if (draft.join() === before.join()) {
      return
    }
    // Shown at once; put back if it could not be saved.
    setPinnedNav(user.id, draft)
    void run(draft).then((isSaved) => {
      if (!isSaved) {
        setPinnedNav(user.id, saved ?? [])
      }
    })
  }

  return {
    pins,
    isEditing: draft !== null,
    isSaving,
    startEditing: () => setDraft(pins.map((item) => item.path)),
    finishEditing,
    toggle: (path) => setDraft((paths) => paths && togglePin(paths, path)),
    move: (path, step) => setDraft((paths) => paths && movePin(paths, path, step)),
  }
}
