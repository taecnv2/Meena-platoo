import { useCallback, useRef } from 'react'

/**
 * Wraps a save so that pressing the button again before it has finished does nothing. A disabled
 * button is drawn too late to stop the second half of a double click, which would book the goods twice.
 */
export function useOnce() {
  const isRunning = useRef(false)
  return useCallback(
    <TArgs extends unknown[]>(action: (...args: TArgs) => Promise<void>) =>
      async (...args: TArgs): Promise<void> => {
        if (isRunning.current) {
          return
        }
        isRunning.current = true
        try {
          await action(...args)
        } finally {
          isRunning.current = false
        }
      },
    [],
  )
}
