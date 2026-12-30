import { describe, expect, it } from 'vitest'
import { can } from './permissions'

describe('can', () => {
  it('marketing và tài khoản không có vai trò không xem được khách', () => {
    expect(can.viewCustomers('marketing')).toBe(false)
    expect(can.viewCustomers(null)).toBe(false)
  })

  it('ban giám đốc xem được nhưng không sửa, không ghi chú', () => {
    expect(can.viewCustomers('director')).toBe(true)
    expect(can.editCustomers('director')).toBe(false)
    expect(can.addActivity('director')).toBe(false)
  })

  it('chỉ admin và leader được chuyển khách; sale chỉ được trả về kho', () => {
    expect(can.transferCustomer('admin')).toBe(true)
    expect(can.transferCustomer('sale_leader')).toBe(true)
    expect(can.transferCustomer('sale')).toBe(false)
    expect(can.returnCustomer('sale')).toBe(true)
    expect(can.returnCustomer('sale_leader')).toBe(false)
  })
})
