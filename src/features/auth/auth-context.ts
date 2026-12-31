import { createContext, useContext } from 'react'
import type { AppRole } from '@/lib/labels'

export type CurrentUser = {
  id: string
  email: string
  fullName: string
  /** NULL khi tài khoản bị khóa hoặc chưa được cấp vai trò. */
  role: AppRole | null
  /** Tài khoản do admin tạo với mật khẩu tạm: phải đổi mật khẩu trước khi dùng. */
  mustChangePassword: boolean
}

export type AuthState =
  | { status: 'loading' }
  | { status: 'signed_out' }
  | { status: 'signed_in'; user: CurrentUser }

export type AuthContextValue = AuthState & {
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth phải dùng bên trong <AuthProvider>')
  return value
}

/** Người dùng đã đăng nhập (dùng trong các trang đã được RequireAuth bảo vệ). */
export function useCurrentUser(): CurrentUser {
  const auth = useAuth()
  if (auth.status !== 'signed_in') throw new Error('Chưa đăng nhập')
  return auth.user
}
