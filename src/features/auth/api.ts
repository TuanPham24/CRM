import { supabase } from '@/lib/supabase'
import type { CurrentUser } from './auth-context'

/**
 * Lấy họ tên và vai trò của người đang đăng nhập.
 * current_app_role() trả NULL nếu tài khoản bị khóa hoặc chưa có vai trò.
 */
export async function fetchCurrentUser(id: string, email: string): Promise<CurrentUser> {
  const [roleRes, profileRes] = await Promise.all([
    supabase.rpc('current_app_role'),
    supabase.from('profiles').select('full_name').eq('id', id).maybeSingle(),
  ])
  if (roleRes.error) throw roleRes.error
  if (profileRes.error) throw profileRes.error
  return {
    id,
    email,
    fullName: profileRes.data?.full_name || email,
    role: roleRes.data ?? null,
  }
}
