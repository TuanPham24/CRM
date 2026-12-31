import { describe, expect, it } from 'vitest'
import { newPasswordSchema } from './password-schema'

describe('newPasswordSchema', () => {
  it('nhận mật khẩu đủ mạnh và khớp', () => {
    expect(newPasswordSchema.safeParse({ password: 'matkhau2026', confirm: 'matkhau2026' }).success).toBe(true)
  })

  it.each([
    ['ngan123', 'ngan123'],
    ['chicochukhongso', 'chicochukhongso'],
    ['1234567890', '1234567890'],
    ['matkhau2026', 'matkhau2027'],
  ])('từ chối %s / %s', (password, confirm) => {
    expect(newPasswordSchema.safeParse({ password, confirm }).success).toBe(false)
  })
})
