import { describe, expect, it } from 'vitest'
import { LEAD_KEY_RE, parseConsent, parseWebsiteLead, sha256Hex } from './website-lead'

describe('parseConsent', () => {
  it.each([
    [true, true],
    ['Tôi đồng ý với chính sách bảo mật', true],
    [['Đồng ý'], true],
    ['Có', true],
    ['', false],
    ['Không', false],
    [false, false],
    [undefined, false],
  ])('%j -> %s', (v, expected) => expect(parseConsent(v)).toBe(expected))
})

describe('parseWebsiteLead', () => {
  it('chuẩn hóa dữ liệu hợp lệ', () => {
    const r = parseWebsiteLead({ full_name: '  Nguyễn   Văn  Mẫu ', phone: ' 0900 000 000 ', email: '', consent: 'Đồng ý', need: ['AI', 'Video'] })
    expect(r).toEqual({
      ok: true,
      value: { full_name: 'Nguyễn Văn Mẫu', phone: '0900 000 000', email: '', need: 'AI, Video', campaign: '', consent: true, marketing_consent: false },
    })
  })

  it('ô bẫy bot có dữ liệu thì bỏ qua', () => {
    expect(parseWebsiteLead({ full_name: 'Bot', phone: '0900000000', website: 'http://spam' })).toEqual({ ok: false, error: 'honeypot' })
  })

  it.each([
    [null, 'invalid_body'],
    [[], 'invalid_body'],
    [{ full_name: 'A' }, 'missing_contact'],
    [{ full_name: 'A', phone: '0'.repeat(41) }, 'too_long'],
    [{ full_name: 'A', phone: '0900000000', need: 'x'.repeat(1001) }, 'too_long'],
  ])('từ chối %j -> %s', (body, error) => expect(parseWebsiteLead(body)).toEqual({ ok: false, error }))
})

describe('sha256Hex / LEAD_KEY_RE', () => {
  it('băm giống Postgres encode(sha256(...), hex)', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
  it('chỉ nhận mã khóa dạng lf_ + 64 hex', () => {
    expect(LEAD_KEY_RE.test('lf_' + 'a'.repeat(64))).toBe(true)
    expect(LEAD_KEY_RE.test('lf_' + 'a'.repeat(63))).toBe(false)
    expect(LEAD_KEY_RE.test('eyJhbGci')).toBe(false)
  })
})
