import { z } from 'zod'

/**
 * Biến môi trường frontend. Chỉ được có URL và anon/publishable key (công khai).
 * Mọi key bí mật (service_role, sb_secret_…) bị từ chối để không lọt vào bundle.
 */
const envSchema = z.object({
  VITE_SUPABASE_URL: z.url({ error: 'VITE_SUPABASE_URL phải là URL hợp lệ' }),
  VITE_SUPABASE_ANON_KEY: z
    .string()
    .min(1, { error: 'Thiếu VITE_SUPABASE_ANON_KEY' })
    .refine((key) => !key.startsWith('sb_secret_'), {
      error: 'Không được dùng secret key ở frontend',
    })
    .refine((key) => !isServiceRoleJwt(key), {
      error: 'Không được dùng service_role key ở frontend',
    }),
})

export type Env = z.infer<typeof envSchema>

/** Đọc role trong payload JWT (key kiểu cũ) mà không in key ra. */
function isServiceRoleJwt(key: string): boolean {
  const payload = key.split('.')[1]
  if (!payload) return false
  try {
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as {
      role?: unknown
    }
    return json.role === 'service_role'
  } catch {
    return false
  }
}

export function parseEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw)
  if (!result.success) {
    // Chỉ báo tên biến và lỗi, không bao giờ in giá trị.
    const issues = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
    throw new Error(`Cấu hình môi trường không hợp lệ:\n${issues.join('\n')}`)
  }
  return result.data
}
