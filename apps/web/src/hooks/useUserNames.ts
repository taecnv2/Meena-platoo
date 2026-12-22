import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { usersApi } from '@/api/endpoints/users'

/** user id -> name, for "who did this" labels. */
export function useUserNames(): Map<string, string> {
  const { data } = useQuery({ queryKey: ['users', 'names'], queryFn: usersApi.names, staleTime: 5 * 60_000 })
  return useMemo(() => new Map((data ?? []).map((user) => [user._id, user.name])), [data])
}
