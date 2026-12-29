import { describe, expect, it } from 'vitest'
import { formatPhone, isValidPhone, maskPhone, normalizePhone } from './phone'

// Cùng bộ ca với test pgTAP (supabase/tests/03_customers.test.sql) để frontend và DB khớp nhau.
describe('normalizePhone', () => {
  it.each([
    ['0912 345 678', '0912345678'],
    ['0912.345.678', '0912345678'],
    ['+84 912 345 678', '0912345678'],
    ['84912345678', '0912345678'],
    ['+84 0912-345-678', '0912345678'],
    ['+1 (415) 555-0100', '+14155550100'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected)
  })

  it.each([[''], ['   '], ['abc'], [null], [undefined]])('trả null khi không có chữ số: %s', (input) => {
    expect(normalizePhone(input)).toBeNull()
  })

  it('giữ nguyên số bắt đầu bằng 84 nhưng không đủ 11 chữ số', () => {
    expect(normalizePhone('0845678901')).toBe('0845678901')
  })
})

describe('isValidPhone', () => {
  it('chấp nhận số di động 10 số và số bàn 11 số', () => {
    expect(isValidPhone('0912 345 678')).toBe(true)
    expect(isValidPhone('02434567890')).toBe(true)
  })

  it('từ chối số quá ngắn hoặc rỗng', () => {
    expect(isValidPhone('12345')).toBe(false)
    expect(isValidPhone('')).toBe(false)
  })
})

describe('formatPhone', () => {
  it('hiển thị dạng 0912 345 678', () => {
    expect(formatPhone('+84912345678')).toBe('0912 345 678')
  })

  it('trả chuỗi rỗng khi không có số', () => {
    expect(formatPhone(null)).toBe('')
  })
})

describe('maskPhone', () => {
  it('che phần giữa SĐT', () => {
    expect(maskPhone('0912345678')).toBe('0912***678')
  })
})
