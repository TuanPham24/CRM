// Kiểm tra dữ liệu tạo tài khoản + sinh mật khẩu tạm. Thuần TypeScript để Vitest test được.

export const CREATABLE_ROLES = ['sale', 'sale_leader', 'director', 'marketing'] as const
export type CreatableRole = (typeof CREATABLE_ROLES)[number]

export type CreateUserInput = {
  email: string
  full_name: string
  role: CreatableRole
  team_id: string | null
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Trả về input đã chuẩn hóa, hoặc mã lỗi (không chứa dữ liệu người dùng). */
export function parseCreateUserInput(body: unknown): { ok: true; value: CreateUserInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'invalid_body' }
  const b = body as Record<string, unknown>
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : ''
  const fullName = typeof b.full_name === 'string' ? b.full_name.trim().replace(/\s+/g, ' ') : ''
  const role = b.role
  const teamId = b.team_id == null || b.team_id === '' ? null : b.team_id

  if (!EMAIL_RE.test(email) || email.length > 254) return { ok: false, error: 'invalid_email' }
  if (fullName.length < 1 || fullName.length > 120) return { ok: false, error: 'invalid_full_name' }
  if (typeof role !== 'string' || !(CREATABLE_ROLES as readonly string[]).includes(role)) {
    return { ok: false, error: 'invalid_role' }
  }
  if (teamId !== null && (typeof teamId !== 'string' || !UUID_RE.test(teamId))) {
    return { ok: false, error: 'invalid_team' }
  }
  return { ok: true, value: { email, full_name: fullName, role: role as CreatableRole, team_id: teamId } }
}

/** Đặt lại mật khẩu: body { action: 'reset_password', user_id }. */
export function parseResetPasswordInput(body: unknown): { ok: true; userId: string } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'invalid_body' }
  const userId = (body as Record<string, unknown>).user_id
  if (typeof userId !== 'string' || !UUID_RE.test(userId)) return { ok: false, error: 'invalid_user' }
  return { ok: true, userId: userId.toLowerCase() }
}

export const isResetPasswordRequest = (body: unknown): boolean =>
  !!body && typeof body === 'object' && (body as Record<string, unknown>).action === 'reset_password'

// Bỏ ký tự dễ nhầm (0/O, 1/l/I) để đọc cho người mới qua điện thoại không sai.
const LETTERS = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ'
const DIGITS = '23456789'

/** Mật khẩu tạm 14 ký tự, có cả chữ và số (đáp ứng yêu cầu letters_digits, tối thiểu 10). */
export function generateTempPassword(length = 14, random: (n: number) => Uint8Array = randomBytes): string {
  const all = LETTERS + DIGITS
  for (;;) {
    const bytes = random(length)
    let out = ''
    for (const b of bytes) out += all[b % all.length]
    if (/[a-zA-Z]/.test(out) && /\d/.test(out)) return out
  }
}

function randomBytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n))
}
