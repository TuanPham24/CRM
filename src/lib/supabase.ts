import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { getAccessToken } from './auth-session'
import { parseEnv } from './env'

const env = parseEnv(import.meta.env)

/** Địa chỉ Edge Function website-lead (để admin dán vào Apps Script của Google Sheet). */
export const WEBSITE_LEAD_URL = `${env.VITE_SUPABASE_URL.replace(/\/$/, '')}/functions/v1/website-lead`

/**
 * Supabase client duy nhất của frontend (dùng anon/publishable key).
 * An toàn dữ liệu phụ thuộc hoàn toàn vào RLS trong database.
 *
 * Phiên đăng nhập do /api/auth quản lý (refresh token trong cookie HttpOnly,
 * access token trong bộ nhớ). Vì dùng tùy chọn `accessToken`, supabase-js không tự
 * lưu phiên vào localStorage và `supabase.auth` không được dùng.
 */
export const supabase = createClient<Database>(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
  accessToken: getAccessToken,
})
