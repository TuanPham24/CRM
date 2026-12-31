import { format, parseISO } from 'date-fns'

/** Múi giờ hiển thị của toàn hệ thống. */
export const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh'

const vndFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })

const dateTimeParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: VN_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

/** Tiền VND (số nguyên): "1.250.000 ₫". Rỗng khi không có giá trị. */
export function formatVnd(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return ''
  return `${vndFormatter.format(value)} ₫`
}

function vnParts(value: string): Record<string, string> | null {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return Object.fromEntries(dateTimeParts.formatToParts(date).map((p) => [p.type, p.value]))
}

/**
 * Ngày "dd/MM/yyyy".
 * - Cột `date` ("2026-12-30") hiển thị đúng ngày đó, không đổi múi giờ.
 * - Cột `timestamptz` quy về giờ Việt Nam.
 */
export function formatDate(value: string | null | undefined): string {
  if (!value) return ''
  if (DATE_ONLY.test(value)) return format(parseISO(value), 'dd/MM/yyyy')
  const p = vnParts(value)
  return p ? `${p.day}/${p.month}/${p.year}` : ''
}

/** Ngày giờ "dd/MM/yyyy HH:mm" theo giờ Việt Nam. */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return ''
  const p = vnParts(value)
  return p ? `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}` : ''
}

/** Ngày hôm nay theo giờ Việt Nam, dạng "yyyy-MM-dd" (dùng cho input type="date"). */
export function todayVn(now: Date = new Date()): string {
  const p = vnParts(now.toISOString())
  return p ? `${p.year}-${p.month}-${p.day}` : ''
}

/** Tên hiển thị của người dùng: họ tên, thiếu thì email (tài khoản tạo trên Dashboard có thể chưa có họ tên). */
export function personName(
  person: { full_name?: string | null; email?: string | null } | null | undefined,
  fallback = '—',
): string {
  return person?.full_name?.trim() || person?.email?.trim() || fallback
}
