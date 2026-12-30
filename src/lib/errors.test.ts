import { describe, expect, it } from 'vitest'
import { toUserMessage } from './errors'

describe('toUserMessage', () => {
  it('giữ thông báo tiếng Việt từ hàm nghiệp vụ', () => {
    expect(toUserMessage({ code: 'P0001', message: 'Cần ghi lý do' })).toBe('Cần ghi lý do')
  })

  it('giữ thông báo quyền viết sẵn, thay thông báo RLS kỹ thuật', () => {
    expect(toUserMessage({ code: '42501', message: 'Chỉ được giao cho thành viên trong nhóm của bạn' }))
      .toBe('Chỉ được giao cho thành viên trong nhóm của bạn')
    expect(toUserMessage({ code: '42501', message: 'new row violates row-level security policy for table "customers"' }))
      .toBe('Bạn không có quyền thực hiện thao tác này')
  })

  it('giữ thông báo tiếng Việt của trigger khi vi phạm ràng buộc, thay thông báo tiếng Anh', () => {
    expect(toUserMessage({ code: '23514', message: 'Thời điểm hoạt động không được ở tương lai' }))
      .toBe('Thời điểm hoạt động không được ở tương lai')
    expect(toUserMessage({ code: '23514', message: 'new row violates check constraint "customers_phone_format"' }))
      .toBe('Dữ liệu không hợp lệ, vui lòng kiểm tra lại')
  })

  it('báo trùng khách khi vi phạm unique', () => {
    expect(toUserMessage({ code: '23505', message: 'duplicate key value' })).toMatch(/trùng/)
  })

  it('báo sai mật khẩu bằng tiếng Việt', () => {
    expect(toUserMessage({ message: 'Invalid login credentials', status: 400 })).toBe('Email hoặc mật khẩu không đúng')
  })

  it('báo khi bị chặn do đăng nhập sai nhiều lần', () => {
    expect(toUserMessage({ code: 'rate_limited', status: 429 })).toMatch(/quá nhiều lần/)
  })

  it('không lộ thông báo kỹ thuật lạ', () => {
    expect(toUserMessage({ code: 'XX000', message: 'relation "x" does not exist' })).toBe('Đã có lỗi xảy ra, vui lòng thử lại')
    expect(toUserMessage(undefined)).toBe('Đã có lỗi xảy ra, vui lòng thử lại')
  })
})
