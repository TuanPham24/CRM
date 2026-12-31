// Edge Function: xuất danh sách khách ra CSV (mở được bằng Excel).
// - KHÔNG dùng service_role: gọi RPC export_customers bằng JWT của người gọi. Hàm trong DB tự kiểm tra
//   vai trò (admin, ban giám đốc) và ghi export_logs cùng transaction với việc đọc dữ liệu.
// - Không log dữ liệu khách hay bộ lọc chi tiết; lỗi trả về chỉ là mã ngắn.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { customersToCsv, type ExportRow } from '../_shared/csv.ts'
import { bearerToken, corsHeaders, errorJson } from '../_shared/http.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''

const FILTER_KEYS = ['consult_status', 'source_id', 'owner', 'created_from', 'created_to'] as const

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })
  if (req.method !== 'POST') return errorJson('method_not_allowed', 405)
  if (!SUPABASE_URL || !ANON_KEY) {
    console.error('export-customers: thiếu biến môi trường')
    return errorJson('server_misconfigured', 500)
  }
  const token = bearerToken(req)
  if (!token) return errorJson('unauthorized', 401)

  let body: Record<string, unknown> = {}
  try {
    const parsed = await req.json()
    if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>
  } catch {
    return errorJson('invalid_body', 400)
  }
  // Chỉ chuyển các khóa đã biết, giá trị dạng chuỗi ngắn. DB kiểm tra lại kiểu dữ liệu.
  const filters: Record<string, string> = {}
  for (const k of FILTER_KEYS) {
    const v = body[k]
    if (typeof v === 'string' && v !== '' && v.length <= 64) filters[k] = v
  }

  const asCaller = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await asCaller.rpc('export_customers', { p_filters: filters })
  if (error) {
    if (error.code === '42501') return errorJson('forbidden', 403)
    if (error.code === 'P0001') return errorJson('invalid_filters', 400)
    console.error('export-customers: lỗi RPC', error.code ?? '')
    return errorJson('export_failed', 500)
  }

  const rows = (Array.isArray(data) ? data : []) as ExportRow[]
  const stamp = new Date().toISOString().slice(0, 10)
  return new Response(customersToCsv(rows), {
    status: 200,
    headers: {
      ...corsHeaders,
      'Access-Control-Expose-Headers': 'Content-Disposition, X-Row-Count',
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="khach-hang-${stamp}.csv"`,
      'X-Row-Count': String(rows.length),
      'Cache-Control': 'no-store',
    },
  })
})
