import { describe, expect, it } from 'vitest'
import { parseEnv } from './env'

/** Tạo JWT giả (không có chữ ký thật) với role cho trước. */
function fakeJwt(role: string): string {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '')
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role })}.fake-signature`
}

const url = 'http://127.0.0.1:54321'

describe('parseEnv', () => {
  it('chấp nhận URL và anon key hợp lệ', () => {
    const env = parseEnv({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: fakeJwt('anon') })
    expect(env.VITE_SUPABASE_URL).toBe(url)
  })

  it('chấp nhận publishable key kiểu mới', () => {
    expect(() =>
      parseEnv({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: 'sb_publishable_test' }),
    ).not.toThrow()
  })

  it('báo lỗi khi thiếu biến', () => {
    expect(() => parseEnv({})).toThrow(/VITE_SUPABASE_URL/)
  })

  it('báo lỗi khi URL không hợp lệ', () => {
    expect(() =>
      parseEnv({ VITE_SUPABASE_URL: 'khong-phai-url', VITE_SUPABASE_ANON_KEY: 'x' }),
    ).toThrow(/URL hợp lệ/)
  })

  it('từ chối service_role key', () => {
    expect(() =>
      parseEnv({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: fakeJwt('service_role') }),
    ).toThrow(/service_role/)
  })

  it('từ chối secret key kiểu mới', () => {
    expect(() =>
      parseEnv({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: 'sb_secret_test' }),
    ).toThrow(/secret key/)
  })

  it('không in giá trị key trong thông báo lỗi', () => {
    const key = fakeJwt('service_role')
    try {
      parseEnv({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key })
    } catch (e) {
      expect((e as Error).message).not.toContain(key)
    }
  })
})
