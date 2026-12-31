import { z } from 'zod'
import { isValidPhone, normalizePhone } from '@/lib/phone'
import { BOM } from './sheet-reader'

/** Các trường nhận khi import (khớp tham số của RPC import_customers_batch). */
export const IMPORT_FIELDS = [
  { key: 'full_name', label: 'Họ tên', required: true },
  { key: 'phone', label: 'Số điện thoại' },
  { key: 'email', label: 'Email' },
  { key: 'company_name', label: 'Công ty' },
  { key: 'job_title', label: 'Chức vụ' },
  { key: 'province', label: 'Tỉnh/thành' },
  { key: 'need_summary', label: 'Nhu cầu' },
  { key: 'source', label: 'Nguồn' },
  { key: 'campaign', label: 'Chiến dịch' },
  { key: 'collected_at', label: 'Ngày thu thập' },
  { key: 'marketing_consent', label: 'Đồng ý nhận quảng cáo' },
] as const

export type ImportFieldKey = (typeof IMPORT_FIELDS)[number]['key']
/** Trường -> chỉ số cột trong file (-1 = không dùng). */
export type ColumnMapping = Record<ImportFieldKey, number>

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const SYNONYMS: Record<ImportFieldKey, string[]> = {
  full_name: ['ho ten', 'ho va ten', 'ten khach', 'ten khach hang', 'khach hang', 'ten', 'full name', 'name', 'ho ten khach hang'],
  phone: ['sdt', 'so dien thoai', 'dien thoai', 'dt', 'phone', 'phone number', 'mobile', 'so dt', 'zalo'],
  email: ['email', 'e mail', 'mail', 'thu dien tu'],
  company_name: ['cong ty', 'ten cong ty', 'company', 'doanh nghiep', 'don vi'],
  job_title: ['chuc vu', 'vi tri', 'job title', 'title', 'chuc danh'],
  province: ['tinh', 'tinh thanh', 'thanh pho', 'tinh tp', 'khu vuc', 'province', 'city'],
  need_summary: ['nhu cau', 'ghi chu', 'mo ta', 'note', 'notes', 'need'],
  source: ['nguon', 'nguon khach', 'source', 'kenh'],
  campaign: ['chien dich', 'campaign', 'utm campaign'],
  collected_at: ['ngay', 'ngay thu thap', 'ngay tao', 'thoi gian', 'created at', 'date'],
  marketing_consent: ['dong y', 'dong y nhan quang cao', 'consent', 'marketing consent', 'nhan quang cao'],
}

/** Đoán cột theo tên tiêu đề (không phân biệt dấu, hoa/thường). */
export function guessMapping(headers: string[]): ColumnMapping {
  const folded = headers.map(fold)
  const used = new Set<number>()
  const mapping = {} as ColumnMapping
  for (const { key } of IMPORT_FIELDS) {
    let idx = folded.findIndex((h, i) => !used.has(i) && SYNONYMS[key].includes(h))
    // "Nguồn" chỉ ghép khi tiêu đề trùng hẳn: cột kiểu "Bạn biết workshop qua nguồn nào?" thường chứa chữ tự do.
    if (idx === -1 && key !== 'source') idx = folded.findIndex((h, i) => !used.has(i) && h !== '' && SYNONYMS[key].some((s) => s.length > 3 && h.includes(s)))
    if (idx !== -1) used.add(idx)
    mapping[key] = idx
  }
  return mapping
}

export type LeadSourceOption = { id: string; name: string; code?: string }

/** Cách viết thường gặp trong file của sale/marketing -> mã nguồn (đã bỏ dấu, chữ thường). */
const SOURCE_ALIASES: Array<[code: string, words: string[]]> = [
  ['facebook', ['facebook', 'fb', 'face', 'fanpage', 'messenger', 'meta']],
  ['tiktok', ['tiktok', 'tik tok', 'tt']],
  ['website', ['website', 'web', 'landing page', 'landing', 'form', 'google form']],
  ['zalo', ['zalo', 'zl']],
  ['gioi_thieu', ['gioi thieu', 'ban be gioi thieu', 'nguoi quen', 'nguoi quen gioi thieu', 'referral']],
  ['tu_tim', ['tu tim', 'tu khai thac']],
  ['su_kien', ['su kien', 'workshop', 'event', 'hoi thao', 'offline']],
  ['partner', ['partner', 'ctv', 'cong tac vien', 'doi tac']],
  ['khac', ['khac', 'other']],
]

/**
 * Nhận ra nguồn từ chữ trong file: trùng tên/mã nguồn, trùng cách viết thường gặp, hoặc chứa nguyên một
 * cách viết đó (ví dụ "Fanpage NetViet" -> Facebook). Không nhận ra thì trả '' (dùng nguồn mặc định).
 */
export function resolveSource(raw: string, sources: LeadSourceOption[]): string {
  const value = fold(raw)
  if (value === '') return ''
  const byCode = new Map(sources.filter((s) => s.code).map((s) => [s.code as string, s.id]))
  for (const s of sources) {
    if (fold(s.name) === value || (s.code && fold(s.code) === value)) return s.id
  }
  for (const [code, words] of SOURCE_ALIASES) {
    if (words.includes(value) && byCode.has(code)) return byCode.get(code) as string
  }
  const tokens = ` ${value} `
  for (const [code, words] of SOURCE_ALIASES) {
    if (!byCode.has(code)) continue
    if (words.some((w) => w.length >= 4 && tokens.includes(` ${w} `))) return byCode.get(code) as string
  }
  return ''
}

export type ParsedRow = {
  /** Số dòng trong file (dòng tiêu đề là 1). */
  row_number: number
  full_name: string
  phone: string
  email: string
  company_name: string
  job_title: string
  province: string
  need_summary: string
  source_id: string
  campaign: string
  collected_at: string
  marketing_consent: boolean
  /** Mã lỗi (rỗng = hợp lệ). */
  errors: RowError[]
  /** Chữ ở cột "Nguồn" không nhận ra: dòng vẫn nhập, dùng nguồn mặc định. */
  source_unrecognized: string | null
  /** Trùng với dòng trước trong file / với khách đã có. */
  duplicate: 'file' | 'existing' | null
  phone_normalized: string | null
  email_normalized: string | null
}

export type RowError = 'missing_name' | 'name_too_long' | 'missing_contact' | 'invalid_phone' | 'invalid_email' | 'invalid_date' | 'too_long'

export const ROW_ERROR_LABELS: Record<RowError | 'invalid_source' | 'invalid_name', string> = {
  missing_name: 'Thiếu họ tên',
  name_too_long: 'Họ tên quá 120 ký tự',
  invalid_name: 'Họ tên không hợp lệ',
  missing_contact: 'Cần SĐT hoặc email',
  invalid_phone: 'SĐT không hợp lệ',
  invalid_email: 'Email không hợp lệ',
  invalid_source: 'Nguồn không hợp lệ',
  invalid_date: 'Ngày không hợp lệ',
  too_long: 'Có ô quá dài',
}

const MAX_LEN: Partial<Record<ImportFieldKey, number>> = {
  company_name: 200,
  job_title: 100,
  province: 100,
  need_summary: 1000,
  campaign: 200,
}

/** Ngày dạng dd/MM/yyyy, d/M/yyyy, yyyy-MM-dd (có thể kèm giờ). Trả ISO yyyy-MM-dd hoặc null. */
export function parseDate(raw: string): string | null {
  const s = raw.trim()
  let y: number, m: number, d: number
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s)
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  else if ((match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(s))) [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])]
  else return null
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d || y < 2000) return null
  return date.toISOString().slice(0, 10)
}

const TRUE_VALUES = new Set(['co', 'x', 'yes', 'y', 'true', '1', 'dong y'])

export function normalizeEmail(raw: string): string | null {
  const s = raw.trim().toLowerCase()
  return s === '' ? null : s
}

/** Chuyển dòng thô thành dữ liệu import + lỗi theo dòng. Dòng tiêu đề là rows[0]. */
export function buildRows(
  rows: string[][],
  mapping: ColumnMapping,
  sources: LeadSourceOption[],
  existing: { phones: Set<string>; emails: Set<string> } = { phones: new Set(), emails: new Set() },
): ParsedRow[] {
  const seenPhones = new Set<string>()
  const seenEmails = new Set<string>()
  const out: ParsedRow[] = []

  rows.slice(1).forEach((cells, i) => {
    const get = (k: ImportFieldKey) => (mapping[k] >= 0 ? (cells[mapping[k]] ?? '').trim() : '')
    if (cells.every((c) => (c ?? '').trim() === '')) return

    const errors: RowError[] = []
    const full_name = get('full_name').replace(/\s+/g, ' ')
    if (full_name === '') errors.push('missing_name')
    else if (full_name.length > 120) errors.push('name_too_long')

    const phone = get('phone')
    const email = get('email')
    if (phone === '' && email === '') errors.push('missing_contact')
    if (phone !== '' && !isValidPhone(phone)) errors.push('invalid_phone')
    if (email !== '' && (email.length > 254 || !z.email().safeParse(email).success)) errors.push('invalid_email')

    const sourceRaw = get('source')
    const source_id = resolveSource(sourceRaw, sources)
    const source_unrecognized = sourceRaw !== '' && source_id === '' ? sourceRaw.slice(0, 60) : null

    let collected_at = ''
    const dateRaw = get('collected_at')
    if (dateRaw !== '') {
      collected_at = parseDate(dateRaw) ?? ''
      if (!collected_at) errors.push('invalid_date')
    }

    for (const [k, max] of Object.entries(MAX_LEN) as Array<[ImportFieldKey, number]>) {
      if (get(k).length > max) {
        errors.push('too_long')
        break
      }
    }

    const phone_normalized = phone !== '' && isValidPhone(phone) ? normalizePhone(phone) : null
    const email_normalized = errors.includes('invalid_email') ? null : normalizeEmail(email)

    let duplicate: ParsedRow['duplicate'] = null
    if ((phone_normalized && existing.phones.has(phone_normalized)) || (email_normalized && existing.emails.has(email_normalized))) {
      duplicate = 'existing'
    } else if ((phone_normalized && seenPhones.has(phone_normalized)) || (email_normalized && seenEmails.has(email_normalized))) {
      duplicate = 'file'
    }
    if (errors.length === 0 && duplicate === null) {
      if (phone_normalized) seenPhones.add(phone_normalized)
      if (email_normalized) seenEmails.add(email_normalized)
    }

    out.push({
      row_number: i + 2,
      full_name,
      phone,
      email,
      company_name: get('company_name'),
      job_title: get('job_title'),
      province: get('province'),
      need_summary: get('need_summary'),
      source_id,
      campaign: get('campaign'),
      collected_at,
      marketing_consent: TRUE_VALUES.has(fold(get('marketing_consent'))),
      errors,
      source_unrecognized,
      duplicate,
      phone_normalized,
      email_normalized,
    })
  })
  return out
}

/** Dòng sẽ gửi lên: hợp lệ và không trùng. */
export const isImportable = (r: ParsedRow) => r.errors.length === 0 && r.duplicate === null

/** Dữ liệu gửi cho RPC (không gửi trường nội bộ). */
export function toRpcRow(r: ParsedRow) {
  return {
    row_number: r.row_number,
    full_name: r.full_name,
    phone: r.phone,
    email: r.email,
    company_name: r.company_name,
    job_title: r.job_title,
    province: r.province,
    need_summary: r.need_summary,
    source_id: r.source_id,
    campaign: r.campaign,
    collected_at: r.collected_at,
    marketing_consent: r.marketing_consent,
  }
}

/** File mẫu CSV (UTF-8 có BOM để Excel đọc đúng tiếng Việt). Dữ liệu ví dụ là giả. */
export function templateCsv(): string {
  const header = IMPORT_FIELDS.map((f) => f.label).join(',')
  const example = ['Nguyễn Văn Mẫu', '0900 000 000', 'mau@example.com', 'Công ty Mẫu', 'Giám đốc', 'Hà Nội', 'Cần tư vấn gói video', 'Facebook', 'Tết 2027', '31/12/2026', 'Có'].join(',')
  return `${BOM}${header}\r\n${example}\r\n`
}
