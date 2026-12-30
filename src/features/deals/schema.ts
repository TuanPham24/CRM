import { z } from 'zod'
import {
  DEAL_LOST_REASON_LABELS,
  OPEN_DEAL_STAGES,
  type DealLostReason,
  type OpenDealStage,
} from '@/lib/labels'
import type { Database } from '@/types/database'

/** Thuế suất VAT cho phép (khớp ràng buộc DB). Mặc định 10% (chủ dự án chốt 30/12/2026). */
export const VAT_RATES = [10, 8, 5, 0] as const
export const DEFAULT_VAT_RATE = 10
/** Giới hạn giá trị (khớp CHECK list_amount <= 100.000 tỷ). */
export const MAX_AMOUNT = 100_000_000_000_000

/** "50.000.000" / "50 000 000" / "50000000" → 50000000. Rỗng → 0. Không phải số → NaN. */
export function parseVnd(input: string): number {
  const s = input.trim().replace(/[.\s,₫đ]/gi, '')
  if (s === '') return 0
  return /^\d+$/.test(s) ? Number(s) : Number.NaN
}

/**
 * Xem trước tiền của deal — CÙNG công thức với cột tính trong DB (DB vẫn là nguồn sự thật):
 * doanh số = niêm yết − chiết khấu (trước VAT); VAT làm tròn tới đồng, nửa đồng làm tròn lên.
 */
export function computeDealAmounts(list: number, discount: number, vatRate: number) {
  const amount = list - discount
  const vat = Math.floor((amount * vatRate + 50) / 100)
  return { amount, vat, total: amount + vat }
}

const money = (label: string) =>
  z
    .string()
    .refine((v) => !Number.isNaN(parseVnd(v)), `${label} chỉ gồm chữ số`)
    .refine((v) => {
      const n = parseVnd(v)
      return Number.isNaN(n) || n <= MAX_AMOUNT
    }, `${label} quá lớn`)

const openStages = OPEN_DEAL_STAGES as unknown as [OpenDealStage, ...OpenDealStage[]]

export const dealFormSchema = z
  .object({
    title: z.string().trim().min(1, 'Nhập tên deal').max(200, 'Tối đa 200 ký tự'),
    service_id: z.string(),
    stage: z.enum(openStages),
    expected_close_date: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Ngày không hợp lệ'),
    list_amount: money('Giá niêm yết'),
    discount_amount: money('Chiết khấu'),
    vat_rate_percent: z.enum(['10', '8', '5', '0']),
  })
  .refine((v) => {
    const list = parseVnd(v.list_amount)
    const discount = parseVnd(v.discount_amount)
    // Ô nào nhập sai thì đã có lỗi riêng; chỉ so sánh khi cả hai là số.
    return Number.isNaN(list) || Number.isNaN(discount) || discount <= list
  }, {
    message: 'Chiết khấu không được lớn hơn giá niêm yết',
    path: ['discount_amount'],
  })

export type DealFormValues = z.infer<typeof dealFormSchema>

export const emptyDealForm: DealFormValues = {
  title: '',
  service_id: '',
  stage: 'moi',
  expected_close_date: '',
  list_amount: '',
  discount_amount: '',
  vat_rate_percent: String(DEFAULT_VAT_RATE) as DealFormValues['vat_rate_percent'],
}

type DealUpdate = Database['public']['Tables']['deals']['Update']

/** Chỉ các cột người dùng được sửa (khớp GRANT UPDATE của bảng deals). */
export function toDealUpdate(v: DealFormValues): DealUpdate {
  return {
    title: v.title,
    service_id: v.service_id || null,
    stage: v.stage,
    expected_close_date: v.expected_close_date || null,
    list_amount: parseVnd(v.list_amount),
    discount_amount: parseVnd(v.discount_amount),
    vat_rate_percent: Number(v.vat_rate_percent),
  }
}

export function toDealInsert(customerId: string, v: DealFormValues) {
  return { ...toDealUpdate(v), customer_id: customerId, title: v.title }
}

const lostReasons = Object.keys(DEAL_LOST_REASON_LABELS) as [DealLostReason, ...DealLostReason[]]

export const lostFormSchema = z
  .object({
    reason: z.enum(lostReasons, { error: 'Chọn lý do thua' }),
    note: z.string().trim().max(1000, 'Tối đa 1000 ký tự'),
  })
  .refine((v) => v.reason !== 'khac' || v.note !== '', {
    message: 'Lý do "Khác" cần ghi chú',
    path: ['note'],
  })

export type LostFormValues = z.infer<typeof lostFormSchema>

/** Ngày ký: bắt buộc, không ở tương lai (so với hôm nay theo giờ VN). */
export function signedDateSchema(today: string) {
  return z.object({
    signed_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Chọn ngày ký hợp đồng')
      .refine((v) => v <= today, 'Ngày ký hợp đồng không được ở tương lai'),
  })
}

/** "2026-02-01" → "02/2026". */
export function formatMonth(month: string | null | undefined): string {
  if (!month) return ''
  const [y, m] = month.split('-')
  return y && m ? `${m}/${y}` : ''
}
