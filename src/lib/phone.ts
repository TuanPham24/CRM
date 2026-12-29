/**
 * Chuẩn hóa SĐT — PHẢI khớp với hàm SQL public.normalize_phone
 * (supabase/migrations/20261229094049_customers.sql).
 * - Bỏ khoảng trắng, dấu chấm, gạch, ngoặc.
 * - "+84" / "84" (11 số) -> "0".
 * - Số nước ngoài giữ dạng "+<mã nước><số>".
 * - Chuỗi không có chữ số -> null.
 */
export function normalizePhone(input: string | null | undefined): string | null {
  if (input == null) return null
  const hasPlus = input.trim().startsWith('+')
  let digits = input.replace(/\D/g, '')
  if (digits === '') return null

  if (hasPlus && digits.startsWith('84')) {
    digits = digits.slice(2)
  } else if (hasPlus) {
    return `+${digits}`
  } else if (digits.startsWith('84') && digits.length === 11) {
    digits = digits.slice(2)
  }

  return digits.startsWith('0') ? digits : `0${digits}`
}

/** SĐT hợp lệ theo ràng buộc của bảng customers. */
export function isValidPhone(input: string | null | undefined): boolean {
  const normalized = normalizePhone(input)
  return normalized != null && /^(0\d{9,10}|\+\d{8,15})$/.test(normalized)
}

/** Hiển thị SĐT: "0912 345 678" (10 số), "0243 456 7890" (11 số). Số khác giữ nguyên dạng chuẩn hóa. */
export function formatPhone(input: string | null | undefined): string {
  const normalized = normalizePhone(input)
  if (normalized == null) return ''
  if (/^0\d{9,10}$/.test(normalized)) {
    return `${normalized.slice(0, 4)} ${normalized.slice(4, 7)} ${normalized.slice(7)}`
  }
  return normalized
}

/** Che SĐT khi cần dẫn chứng/log: "0912***678". */
export function maskPhone(input: string | null | undefined): string {
  const normalized = normalizePhone(input)
  if (normalized == null) return ''
  if (normalized.length <= 7) return '***'
  return `${normalized.slice(0, 4)}***${normalized.slice(-3)}`
}
