import { describe, expect, it } from 'vitest'
import { customerFormSchema, emptyCustomerForm, toCustomerInsert, toCustomerUpdate } from './schema'

const valid = { ...emptyCustomerForm, full_name: 'Khách Giả', phone: '0912 345 678', source_id: 's1' }

function errorsOf(values: unknown) {
  const r = customerFormSchema.safeParse(values)
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path.join('.'), i.message]))
}

describe('customerFormSchema', () => {
  it('chấp nhận khách hợp lệ chỉ có SĐT', () => {
    expect(customerFormSchema.safeParse(valid).success).toBe(true)
  })

  it('chấp nhận khách chỉ có email', () => {
    expect(customerFormSchema.safeParse({ ...valid, phone: '', email: 'khach@example.com' }).success).toBe(true)
  })

  it('bắt buộc họ tên, nguồn và ít nhất SĐT hoặc email', () => {
    const errors = errorsOf({ ...valid, full_name: '   ', source_id: '', phone: '' })
    expect(errors.full_name).toBe('Nhập họ tên')
    expect(errors.source_id).toBe('Chọn nguồn khách')
    expect(errors.phone).toBe('Cần ít nhất số điện thoại hoặc email')
  })

  it('báo lỗi SĐT và email sai định dạng', () => {
    const errors = errorsOf({ ...valid, phone: '12345', email: 'khong-phai-email' })
    expect(errors.phone).toBe('Số điện thoại không hợp lệ')
    expect(errors.email).toBe('Email không hợp lệ')
  })

  it('chặn vượt độ dài tối đa như ràng buộc DB', () => {
    expect(errorsOf({ ...valid, full_name: 'a'.repeat(121) }).full_name).toBe('Tối đa 120 ký tự')
    expect(errorsOf({ ...valid, need_summary: 'a'.repeat(1001) }).need_summary).toBe('Tối đa 1000 ký tự')
  })
})

describe('toCustomerUpdate / toCustomerInsert', () => {
  it('đổi chuỗi rỗng thành null và không gửi owner_id khi sửa', () => {
    const payload = toCustomerUpdate({ ...valid, email: '', potential_level: '' })
    expect(payload.email).toBeNull()
    expect(payload.potential_level).toBeNull()
    expect(payload).not.toHaveProperty('owner_id')
  })

  it('sale thêm khách: không gửi owner_id (DB tự định tuyến theo nguồn)', () => {
    expect(toCustomerInsert({ ...valid, owner_id: 'u2' }, false)).not.toHaveProperty('owner_id')
  })

  it('leader thêm khách: gửi owner_id, rỗng = kho chưa giao', () => {
    expect(toCustomerInsert({ ...valid, owner_id: '' }, true).owner_id).toBeNull()
    expect(toCustomerInsert({ ...valid, owner_id: 'u2' }, true).owner_id).toBe('u2')
  })
})
