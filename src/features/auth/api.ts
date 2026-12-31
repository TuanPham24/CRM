import { getAccessToken } from '@/lib/auth-session'
import { parseEnv } from '@/lib/env'
import { supabase } from '@/lib/supabase'
import type { CurrentUser } from './auth-context'

/**
 * Lấy họ tên và vai trò của người đang đăng nhập.
 * current_app_role() trả NULL nếu tài khoản bị khóa hoặc chưa có vai trò.
 */
export async function fetchCurrentUser(id: string, email: string): Promise<CurrentUser> {
  const [roleRes, profileRes] = await Promise.all([
    supabase.rpc('current_app_role'),
    supabase.from('profiles').select('full_name, must_change_password').eq('id', id).maybeSingle(),
  ])
  if (roleRes.error) throw roleRes.error
  if (profileRes.error) throw profileRes.error
  return {
    id,
    email,
    fullName: profileRes.data?.full_name || email,
    role: roleRes.data ?? null,
    mustChangePassword: profileRes.data?.must_change_password ?? false,
  }
}

/**
 * Đổi mật khẩu của chính mình qua Supabase Auth (PUT /auth/v1/user).
 * supabase.auth không dùng được vì client chạy ở chế độ accessToken, nên gọi REST trực tiếp.
 */
export async function changeOwnPassword(password: string): Promise<void> {
  const env = parseEnv(import.meta.env)
  const token = await getAccessToken()
  if (!token) throw { code: 'unauthorized' }
  const res = await fetch(`${env.VITE_SUPABASE_URL}/auth/v1/user`, {
    method: 'PUT',
    headers: { apikey: env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error_code?: string; code?: string }
    throw { code: body.error_code ?? body.code ?? 'password_change_failed' }
  }
  const { error } = await supabase.rpc('clear_must_change_password')
  if (error) throw error
}
