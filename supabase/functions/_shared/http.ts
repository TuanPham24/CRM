// Helper HTTP dùng chung cho Edge Functions. Không import gì riêng của Deno để Vitest test được.

/**
 * Gọi từ trình duyệt (frontend khác tên miền với Supabase) nên cần CORS.
 * Xác thực bằng header Authorization (không dùng cookie) nên cho mọi origin là an toàn.
 */
export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

/** Trả JSON; lỗi chỉ gồm mã ngắn, không có stack, key hay dữ liệu khách. */
export function json(body: unknown, status = 200, extraHeaders: Record<string, string> = corsHeaders): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...extraHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

export function errorJson(code: string, status: number, extra: Record<string, unknown> = {}): Response {
  return json({ error: code, ...extra }, status)
}

export function bearerToken(req: Request): string | null {
  const h = req.headers.get('Authorization') ?? ''
  const m = /^Bearer\s+(.+)$/i.exec(h)
  return m?.[1] ?? null
}
