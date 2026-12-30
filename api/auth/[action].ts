// Vercel Function: POST /api/auth/{login|refresh|logout}
// Chạy cùng tên miền với frontend để cookie HttpOnly + SameSite=Strict hoạt động.
// Chỉ cần SUPABASE_URL + SUPABASE_ANON_KEY (hoặc VITE_SUPABASE_*), KHÔNG dùng service_role.
import { configFromEnv, handleAuthRequest } from '../../server/auth/handler.js'

export async function POST(request: Request): Promise<Response> {
  const action = new URL(request.url).pathname.split('/').filter(Boolean).pop() ?? ''
  return handleAuthRequest(request, action, configFromEnv(process.env))
}

export function GET(request: Request): Promise<Response> {
  return handleAuthRequest(request, '', configFromEnv(process.env))
}
