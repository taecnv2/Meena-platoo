import { useRef } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { getErrorMessage } from '@/api/errors'
import { invalidateAfter, type DataEvent } from '@/api/invalidation'
import { useToast } from '@/components/Toast'

interface SaveActionOptions<TArgs extends unknown[], TResult> {
  action: (...args: TArgs) => Promise<TResult>
  /** Toast shown once it is saved. */
  success: string | ((result: TResult, ...args: TArgs) => string)
  /** What this changes, so the right data is loaded again. */
  changed: DataEvent[]
  /** Runs after the data on screen is up to date: close the dialog, clear the form, go elsewhere. */
  onSuccess?: (result: TResult, ...args: TArgs) => void
}

/**
 * Saves something the way every page should: one request however often the button is pressed, a
 * toast either way, and fresh data afterwards. `run` resolves to whether it was saved.
 */
export function useSaveAction<TArgs extends unknown[], TResult>({
  action,
  success,
  changed,
  onSuccess,
}: SaveActionOptions<TArgs, TResult>) {
  const toast = useToast()
  const queryClient = useQueryClient()
  // State updates too late to stop the second click of a double click.
  const isRunning = useRef(false)
  const { mutateAsync, isPending } = useMutation({
    // Offline, fail at once with a message; the default would hold the save and send it later unasked.
    networkMode: 'always',
    mutationFn: async (args: TArgs) => {
      const result = await action(...args)
      toast.show('success', typeof success === 'function' ? success(result, ...args) : success)
      await invalidateAfter(queryClient, ...changed)
      return result
    },
  })

  const run = async (...args: TArgs): Promise<boolean> => {
    if (isRunning.current) {
      return false
    }
    isRunning.current = true
    try {
      // On its own line: `onSuccess?.(await ...)` would skip the save itself when there is no onSuccess.
      const result = await mutateAsync(args)
      onSuccess?.(result, ...args)
      return true
    } catch (error) {
      toast.show('error', getErrorMessage(error))
      return false
    } finally {
      isRunning.current = false
    }
  }

  return { run, isSaving: isPending }
}
