import type { Session } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import { fetchCurrentUser, signInWithPassword, signOut as apiSignOut } from './api'
import { AuthContext, type AuthContextValue, type AuthState } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  // undefined = đang đọc phiên đăng nhập đã lưu
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session)
    })
    // Không gọi Supabase bên trong callback này (tránh khóa phiên); chỉ cập nhật state.
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  const userId = session?.user.id
  const email = session?.user.email ?? ''
  const userQuery = useQuery({
    queryKey: ['current-user', userId],
    queryFn: () => fetchCurrentUser(userId as string, email),
    enabled: !!userId,
    staleTime: 5 * 60_000,
  })

  const signIn = useCallback(async (e: string, password: string) => {
    await signInWithPassword(e, password)
  }, [])

  const signOut = useCallback(async () => {
    await apiSignOut()
    // Xóa toàn bộ dữ liệu đã cache để người dùng sau không thấy dữ liệu của người trước.
    queryClient.clear()
  }, [queryClient])

  const value = useMemo<AuthContextValue>(() => {
    let state: AuthState
    if (session === undefined) state = { status: 'loading' }
    else if (session === null) state = { status: 'signed_out' }
    else if (userQuery.data) state = { status: 'signed_in', user: userQuery.data }
    else if (userQuery.isError) state = { status: 'signed_out' }
    else state = { status: 'loading' }
    return { ...state, signIn, signOut }
  }, [session, userQuery.data, userQuery.isError, signIn, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
