import { describe, expect, it } from 'vitest'
import {
  computeDealAmounts,
  dealFormSchema,
  emptyDealForm,
  formatMonth,
  lostFormSchema,
  parseVnd,
  signedDateSchema,
  toDealInsert,
  toDealUpdate,
} from './schema'

function errorsOf(schema: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } } }, values: unknown) {
  const r = schema.safeParse(values)
  return r.success ? {} : Object.fromEntries((r.error?.issues ?? []).map((i) => [i.path.join('.'), i.message]))
}

const valid = { ...emptyDealForm, title: 'Gói TVC AI', list_amount: '50.000.000', discount_amount: '5.000.000' }

describe('parseVnd', () => {
  it('đọc số có dấu chấm, khoảng trắng, ký hiệu ₫', () => {
    expect(parseVnd('50.000.000')).toBe(50_000_000)
    expect(parseVnd(' 1 250 000 ₫ ')).toBe(1_250_000)
    expect(parseVnd('')).toBe(0)
  })
  it('không phải số thì NaN (không nhận số âm, số lẻ)', () => {
    expect(parseVnd('-5')).toBeNaN()
    expect(parseVnd('12,5a')).toBeNaN()
  })
})

describe('computeDealAmounts (khớp cột tính trong DB)', () => {
  it('50.000.000 − 5.000.000, VAT 10%', () => {
    expect(computeDealAmounts(50_000_000, 5_000_000, 10)).toEqual({ amount: 45_000_000, vat: 4_500_000, total: 49_500_000 })
  })
  it('VAT 8% của 33.333 = 2.666,64 → 2.667', () => {
    expect(computeDealAmounts(33_333, 0, 8)).toEqual({ amount: 33_333, vat: 2_667, total: 36_000 })
  })
  it('nửa đồng làm tròn lên: 10 × 5% = 0,5 → 1', () => {
    expect(computeDealAmounts(10, 0, 5).vat).toBe(1)
  })
})

describe('dealFormSchema', () => {
  it('chấp nhận deal hợp lệ, VAT mặc định 10%', () => {
    expect(dealFormSchema.safeParse(valid).success).toBe(true)
    expect(emptyDealForm.vat_rate_percent).toBe('10')
  })
  it('bắt buộc tên deal; chiết khấu không lớn hơn giá', () => {
    const e = errorsOf(dealFormSchema, { ...valid, title: ' ', discount_amount: '60.000.000' })
    expect(e.title).toBe('Nhập tên deal')
    expect(e.discount_amount).toBe('Chiết khấu không được lớn hơn giá niêm yết')
  })
  it('báo lỗi tiền không phải số và quá lớn', () => {
    const e = errorsOf(dealFormSchema, { ...valid, list_amount: 'abc', discount_amount: '999999999999999999' })
    expect(e.list_amount).toBe('Giá niêm yết chỉ gồm chữ số')
    expect(e.discount_amount).toBe('Chiết khấu quá lớn')
  })
  it('không cho chọn giai đoạn Thắng/Thua/Chờ duyệt trong form', () => {
    expect(dealFormSchema.safeParse({ ...valid, stage: 'thang' }).success).toBe(false)
  })
})

describe('toDealUpdate / toDealInsert', () => {
  it('đổi chuỗi tiền thành số nguyên, rỗng thành null', () => {
    expect(toDealUpdate(valid)).toEqual({
      title: 'Gói TVC AI',
      service_id: null,
      stage: 'moi',
      expected_close_date: null,
      list_amount: 50_000_000,
      discount_amount: 5_000_000,
      vat_rate_percent: 10,
    })
    expect(toDealInsert('c1', valid)).toMatchObject({ customer_id: 'c1', title: 'Gói TVC AI' })
  })
})

describe('lostFormSchema', () => {
  it('bắt buộc lý do; "Khác" cần ghi chú', () => {
    expect(errorsOf(lostFormSchema, { reason: '', note: '' }).reason).toBe('Chọn lý do thua')
    expect(errorsOf(lostFormSchema, { reason: 'khac', note: ' ' }).note).toBe('Lý do "Khác" cần ghi chú')
    expect(lostFormSchema.safeParse({ reason: 'gia_cao', note: '' }).success).toBe(true)
  })
})

describe('signedDateSchema', () => {
  const s = signedDateSchema('2026-02-10')
  it('chặn ngày trống và ngày tương lai', () => {
    expect(errorsOf(s, { signed_date: '' }).signed_date).toBe('Chọn ngày ký hợp đồng')
    expect(errorsOf(s, { signed_date: '2026-02-11' }).signed_date).toBe('Ngày ký hợp đồng không được ở tương lai')
    expect(s.safeParse({ signed_date: '2026-01-28' }).success).toBe(true)
  })
})

it('formatMonth', () => {
  expect(formatMonth('2026-02-01')).toBe('02/2026')
  expect(formatMonth(null)).toBe('')
})
