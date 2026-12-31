import { describe, expect, it } from 'vitest'
import { generateTempPassword, isResetPasswordRequest, parseCreateUserInput, parseResetPasswordInput } from './create-user.ts'

const TEAM = '51000000-0000-4000-8000-00000000000a'

describe('parseCreateUserInput', () => {
  it('chuẩn hóa email, họ tên và nhận nhóm', () => {
    const r = parseCreateUserInput({ email: '  Sale.Moi@Crm.Local ', full_name: ' Nguyễn   Văn A ', role: 'sale', team_id: TEAM })
    expect(r).toEqual({ ok: true, value: { email: 'sale.moi@crm.local', full_name: 'Nguyễn Văn A', role: 'sale', team_id: TEAM } })
  })

  it('team_id rỗng thành null', () => {
    const r = parseCreateUserInput({ email: 'a@crm.local', full_name: 'A', role: 'sale_leader', team_id: '' })
    expect(r.ok && r.value.team_id).toBeNull()
  })

  it.each([
    [null, 'invalid_body'],
    [{ email: 'khong-phai-email', full_name: 'A', role: 'sale' }, 'invalid_email'],
    [{ email: 'a@crm.local', full_name: '   ', role: 'sale' }, 'invalid_full_name'],
    [{ email: 'a@crm.local', full_name: 'x'.repeat(121), role: 'sale' }, 'invalid_full_name'],
    [{ email: 'a@crm.local', full_name: 'A', role: 'admin' }, 'invalid_role'],
    [{ email: 'a@crm.local', full_name: 'A', role: 'sale', team_id: "1'; drop table x" }, 'invalid_team'],
  ])('từ chối dữ liệu sai %#', (body, error) => {
    expect(parseCreateUserInput(body)).toEqual({ ok: false, error })
  })
})

describe('generateTempPassword', () => {
  it('đủ 14 ký tự, có chữ và số, không có ký tự dễ nhầm', () => {
    for (let i = 0; i < 50; i++) {
      const p = generateTempPassword()
      expect(p).toHaveLength(14)
      expect(p).toMatch(/[a-zA-Z]/)
      expect(p).toMatch(/\d/)
      expect(p).not.toMatch(/[0O1lI]/)
    }
  })

  it('sinh lại khi lần đầu chỉ toàn chữ', () => {
    let call = 0
    // Lần 1: toàn byte 0 => toàn chữ 'a'. Lần 2: xen kẽ chữ (0) và số (49 => '2').
    const fake = (n: number) =>
      call++ === 0 ? new Uint8Array(n) : Uint8Array.from({ length: n }, (_, i) => (i % 2 ? 49 : 0))
    const p = generateTempPassword(10, fake)
    expect(call).toBe(2)
    expect(p).toMatch(/\d/)
  })
})

describe('parseResetPasswordInput', () => {
  it('nhận đúng yêu cầu đặt lại mật khẩu', () => {
    const body = { action: 'reset_password', user_id: '42000000-0000-4000-8000-0000000000E1' }
    expect(isResetPasswordRequest(body)).toBe(true)
    expect(parseResetPasswordInput(body)).toEqual({ ok: true, userId: '42000000-0000-4000-8000-0000000000e1' })
  })
  it('từ chối user_id sai và không nhầm với yêu cầu tạo tài khoản', () => {
    expect(parseResetPasswordInput({ action: 'reset_password', user_id: 'abc' })).toEqual({ ok: false, error: 'invalid_user' })
    expect(parseResetPasswordInput(null)).toEqual({ ok: false, error: 'invalid_body' })
    expect(isResetPasswordRequest({ email: 'a@b.vn', role: 'sale' })).toBe(false)
  })
})
