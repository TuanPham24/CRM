// Edge Function: admin tạo tài khoản (sale, leader, director, marketing) với mật khẩu tạm,
// hoặc đặt lại mật khẩu tạm cho nhân viên (body.action = 'reset_password'; không áp dụng cho admin).
// - Chỉ admin đang hoạt động gọi được (kiểm tra bằng JWT của người gọi qua RPC is_admin).
// - service_role chỉ dùng để tạo auth user; gán vai trò/xếp nhóm gọi bằng JWT của admin
//   (admin_setup_new_user) để nhật ký ghi đúng người thao tác.
// - Không log email, mật khẩu, token. Lỗi trả về chỉ là mã ngắn.
import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  generateTempPassword,
  isResetPasswordRequest,
  parseCreateUserInput,
  parseResetPasswordInput,
} from '../_shared/create-user.ts'
import { bearerToken, corsHeaders, errorJson, json } from '../_shared/http.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })
  if (req.method !== 'POST') return errorJson('method_not_allowed', 405)
  if (!SUPABASE_URL || !ANON_KEY || !SERVICE_ROLE_KEY) {
    console.error('admin-create-user: thiếu biến môi trường')
    return errorJson('server_misconfigured', 500)
  }

  const token = bearerToken(req)
  if (!token) return errorJson('unauthorized', 401)

  const asCaller = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: isAdmin, error: adminErr } = await asCaller.rpc('is_admin')
  if (adminErr || isAdmin !== true) return errorJson('forbidden', 403)

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return errorJson('invalid_body', 400)
  }
  const service = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  if (isResetPasswordRequest(body)) {
    const reset = parseResetPasswordInput(body)
    if (!reset.ok) return errorJson(reset.error, 400)
    // Kiểm tra quyền + đích không phải admin + thu hồi phiên + ghi nhật ký, bằng JWT của admin.
    const { error: prepErr } = await asCaller.rpc('admin_prepare_password_reset', { p_user_id: reset.userId })
    if (prepErr) {
      if (prepErr.code === '42501') return errorJson('forbidden_target', 403)
      return errorJson('reset_rejected', 400, { message: prepErr.message })
    }
    const newPassword = generateTempPassword()
    const { error: updErr } = await service.auth.admin.updateUserById(reset.userId, { password: newPassword })
    if (updErr) {
      console.error('admin-create-user: đặt lại mật khẩu lỗi', updErr.status ?? '')
      return errorJson('reset_failed', 500)
    }
    return json({ user_id: reset.userId, temp_password: newPassword })
  }

  const parsed = parseCreateUserInput(body)
  if (!parsed.ok) return errorJson(parsed.error, 400)
  const input = parsed.value
  const tempPassword = generateTempPassword()
  const { data: created, error: createErr } = await service.auth.admin.createUser({
    email: input.email,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { full_name: input.full_name },
  })
  if (createErr || !created.user) {
    const exists = createErr && (createErr.status === 422 || /already/i.test(createErr.message))
    if (exists) return errorJson('email_exists', 409)
    console.error('admin-create-user: tạo auth user lỗi', createErr?.status ?? '')
    return errorJson('create_failed', 500)
  }

  const userId = created.user.id
  const { error: setupErr } = await asCaller.rpc('admin_setup_new_user', {
    p_user_id: userId,
    p_role: input.role,
    p_team_id: input.team_id,
  })
  if (setupErr) {
    // Tài khoản đã có nhưng chưa có vai trò => chưa dùng được gì (an toàn). Admin gán vai trò thủ công.
    console.error('admin-create-user: gán vai trò lỗi', setupErr.code ?? '')
    return errorJson('setup_failed', 500, { user_id: userId, message: setupErr.message })
  }

  // Mật khẩu tạm chỉ trả về một lần cho admin, không lưu ở đâu khác.
  return json({ user_id: userId, email: input.email, temp_password: tempPassword })
})
