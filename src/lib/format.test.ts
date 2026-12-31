import { describe, expect, it } from 'vitest'
import { formatDate, formatDateTime, formatVnd, personName, todayVn } from './format'

describe('formatVnd', () => {
  it('dùng dấu chấm phân cách hàng nghìn và ký hiệu ₫', () => {
    expect(formatVnd(1250000)).toBe('1.250.000 ₫')
    expect(formatVnd(0)).toBe('0 ₫')
  })

  it('trả rỗng khi không có giá trị', () => {
    expect(formatVnd(null)).toBe('')
    expect(formatVnd(undefined)).toBe('')
  })
})

describe('formatDate', () => {
  it('giữ nguyên ngày của cột date', () => {
    expect(formatDate('2026-12-30')).toBe('30/12/2026')
  })

  it('quy timestamptz về giờ Việt Nam (UTC+7)', () => {
    // 18:30 UTC ngày 31/12 = 01:30 sáng 01/01 giờ VN
    expect(formatDate('2026-12-31T18:30:00Z')).toBe('01/01/2027')
  })

  it('trả rỗng với giá trị rỗng hoặc sai', () => {
    expect(formatDate(null)).toBe('')
    expect(formatDate('khong-phai-ngay')).toBe('')
  })
})

describe('formatDateTime', () => {
  it('hiển thị giờ 24h theo giờ Việt Nam', () => {
    expect(formatDateTime('2026-12-30T02:05:00Z')).toBe('30/12/2026 09:05')
  })
})

describe('todayVn', () => {
  it('lấy ngày theo giờ Việt Nam, không theo UTC', () => {
    expect(todayVn(new Date('2026-12-30T20:00:00Z'))).toBe('2026-12-31')
  })
})

describe('personName', () => {
  it('ưu tiên họ tên, thiếu tên thì dùng email, không có gì thì dùng giá trị mặc định', () => {
    expect(personName({ full_name: 'Nguyễn Văn A', email: 'a@crm.local' })).toBe('Nguyễn Văn A')
    expect(personName({ full_name: '', email: 'a@crm.local' })).toBe('a@crm.local')
    expect(personName({ full_name: '   ', email: 'a@crm.local' })).toBe('a@crm.local')
    expect(personName(null)).toBe('—')
    expect(personName(undefined, '')).toBe('')
  })
})
