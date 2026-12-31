// Tạo CSV an toàn để mở bằng Excel. Thuần TypeScript để Vitest test được.

/** BOM UTF-8 để Excel đọc đúng tiếng Việt. */
const BOM = String.fromCharCode(0xfeff)

/**
 * Một ô CSV. Chặn CSV/formula injection: ô bắt đầu bằng = + - @ (hoặc tab/CR) được thêm dấu ' phía trước
 * để Excel coi là chữ, không chạy công thức.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  let s = String(value)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return BOM + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

const VN_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

/** ISO timestamptz -> "dd/MM/yyyy HH:mm" giờ Việt Nam. */
export function formatVnDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return VN_TIME.format(d).replace(',', '')
}

const CONSULT: Record<string, string> = {
  moi: 'Mới',
  da_goi: 'Đã gọi',
  dang_tu_van: 'Đang tư vấn',
  da_bao_gia: 'Đã báo giá',
  hen_lai: 'Hẹn lại',
  chot: 'Chốt',
  khong_tiem_nang: 'Không tiềm năng',
}
const POTENTIAL: Record<string, string> = { cao: 'Cao', trung_binh: 'Trung bình', thap: 'Thấp' }

export type ExportRow = {
  full_name: string
  phone: string | null
  email: string | null
  company_name: string | null
  job_title: string | null
  province: string | null
  need_summary: string | null
  source_name: string | null
  campaign: string | null
  consult_status: string
  potential_level: string | null
  owner_name: string | null
  collected_at: string | null
  marketing_consent: boolean
  unsubscribed_at: string | null
  created_at: string
}

export const EXPORT_HEADER = [
  'Họ tên', 'SĐT', 'Email', 'Công ty', 'Chức vụ', 'Tỉnh/thành', 'Nhu cầu', 'Nguồn', 'Chiến dịch',
  'Trạng thái tư vấn', 'Mức tiềm năng', 'Người phụ trách', 'Ngày thu thập', 'Đồng ý nhận quảng cáo',
  'Ngày hủy nhận quảng cáo', 'Ngày tạo',
]

export function customersToCsv(rows: ExportRow[]): string {
  return toCsv(
    EXPORT_HEADER,
    rows.map((r) => [
      r.full_name, r.phone, r.email, r.company_name, r.job_title, r.province, r.need_summary,
      r.source_name, r.campaign, CONSULT[r.consult_status] ?? r.consult_status,
      r.potential_level ? (POTENTIAL[r.potential_level] ?? r.potential_level) : '',
      r.owner_name ?? 'Kho (chưa giao)', formatVnDateTime(r.collected_at), r.marketing_consent ? 'Có' : 'Không',
      formatVnDateTime(r.unsubscribed_at), formatVnDateTime(r.created_at),
    ]),
  )
}
