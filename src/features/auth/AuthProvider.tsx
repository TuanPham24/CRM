import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  getSession,
  login,
  logout,
  onSessionChange,
  refreshSession,
  type SessionUser,
} from '@/lib/auth-session'
import { fetchCurrentUser } from './api'
import { AuthContext, type AuthContextValue, type AuthState } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  // undefined = đang khôi phục phiên từ cookie
  const [sessionUser, setSessionUser] = useState<SessionUser | null | undefined>(
    () => getSession()?.user,
  )

  useEffect(() => {
    const unsubscribe = onSessionChange((s) => {
      setSessionUser(s?.user ?? null)
      // Phiên kết thúc (hết hạn, đăng xuất ở tab khác): xóa dữ liệu đã cache.
      if (!s) queryClient.clear()
    })
    // Mở trang: thử khôi phục phiên bằng cookie refresh (HttpOnly).
    if (getSession() === null) {
      refreshSession().catch(() => setSessionUser(null))
    }
    return unsubscribe
  }, [queryClient])

  const userId = sessionUser?.id
  const userQuery = useQuery({
    queryKey: ['current-user', userId],
    queryFn: () => fetchCurrentUser(userId as string, sessionUser?.email ?? ''),
    enabled: !!userId,
    staleTime: 5 * 60_000,
  })

  const signIn = useCallback(async (email: string, password: string) => {
    await login(email, password)
  }, [])

  const signOut = useCallback(async () => {
    try {
      await logout()
    } finally {
      // Xóa toàn bộ dữ liệu đã cache để người dùng sau không thấy dữ liệu của người trước.
      queryClient.clear()
    }
  }, [queryClient])

  const value = useMemo<AuthContextValue>(() => {
    let state: AuthState
    if (sessionUser === undefined) state = { status: 'loading' }
    else if (sessionUser === null) state = { status: 'signed_out' }
    else if (userQuery.data) state = { status: 'signed_in', user: userQuery.data }
    else if (userQuery.isError) state = { status: 'signed_out' }
    else state = { status: 'loading' }
    return { ...state, signIn, signOut }
  }, [sessionUser, userQuery.data, userQuery.isError, signIn, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
