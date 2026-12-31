import { describe, expect, it } from 'vitest'
import { can, dealActions } from './permissions'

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

  it('import: admin, leader; xuất: admin, ban giám đốc; sale và marketing không có', () => {
    expect(can.importCustomers('admin')).toBe(true)
    expect(can.importCustomers('sale_leader')).toBe(true)
    expect(can.importCustomers('sale')).toBe(false)
    expect(can.importCustomers('marketing')).toBe(false)
    expect(can.exportCustomers('director')).toBe(true)
    expect(can.exportCustomers('sale_leader')).toBe(false)
    expect(can.viewDataTools('sale')).toBe(false)
    expect(can.viewDataTools('marketing')).toBe(false)
  })

  it('lead Facebook: admin, leader xử lý; ban giám đốc chỉ xem; sale, marketing không thấy', () => {
    expect(can.handleSocialLeads('sale_leader')).toBe(true)
    expect(can.viewSocialLeads('director')).toBe(true)
    expect(can.handleSocialLeads('director')).toBe(false)
    expect(can.viewSocialLeads('sale')).toBe(false)
    expect(can.viewSocialLeads('marketing')).toBe(false)
  })
})

describe('dealActions', () => {
  const sale = { id: 's1', role: 'sale' as const }
  const leader = { id: 'l1', role: 'sale_leader' as const }
  const admin = { id: 'a1', role: 'admin' as const }
  const director = { id: 'd1', role: 'director' as const }

  it('sale: sửa, báo thắng/thua deal đang mở của mình; không duyệt', () => {
    expect(dealActions(sale, { stage: 'dam_phan', owner_id: 's1' })).toEqual({ edit: true, won: true, lost: true, approve: false })
    expect(dealActions(sale, { stage: 'dam_phan', owner_id: 's2' })).toEqual({ edit: false, won: false, lost: false, approve: false })
    expect(dealActions(sale, { stage: 'cho_duyet', owner_id: 's1' }).approve).toBe(false)
  })

  it('deal chờ duyệt / thắng / thua: không sửa được', () => {
    for (const stage of ['cho_duyet', 'thang', 'thua']) {
      expect(dealActions(admin, { stage, owner_id: 's1' })).toMatchObject({ edit: false, won: false, lost: false })
    }
  })

  it('leader duyệt deal của sale, không tự duyệt deal của mình; admin duyệt được', () => {
    expect(dealActions(leader, { stage: 'cho_duyet', owner_id: 's1' }).approve).toBe(true)
    expect(dealActions(leader, { stage: 'cho_duyet', owner_id: 'l1' }).approve).toBe(false)
    expect(dealActions(admin, { stage: 'cho_duyet', owner_id: 'a1' }).approve).toBe(true)
  })

  it('ban giám đốc chỉ xem', () => {
    expect(dealActions(director, { stage: 'cho_duyet', owner_id: 's1' })).toEqual({ edit: false, won: false, lost: false, approve: false })
    expect(dealActions(director, { stage: 'moi', owner_id: 's1' }).edit).toBe(false)
  })
})

it('chỉ admin vào được trang quản trị', () => {
  expect(can.manageSystem('admin')).toBe(true)
  for (const r of ['director', 'sale_leader', 'sale', 'marketing', null] as const) expect(can.manageSystem(r)).toBe(false)
})

describe('báo cáo', () => {
  it('marketing chỉ có báo cáo tổng hợp theo nguồn, không có doanh số theo người', () => {
    expect(can.viewSourceReport('marketing')).toBe(true)
    expect(can.viewRevenue('marketing')).toBe(false)
    expect(can.viewRevenueByPerson('marketing')).toBe(false)
    expect(can.viewLeadAlerts('marketing')).toBe(false)
  })
  it('sale có doanh số của mình và xếp hạng, không xem từng người', () => {
    expect(can.viewRevenue('sale')).toBe(true)
    expect(can.viewMyRank('sale')).toBe(true)
    expect(can.viewRevenueByPerson('sale')).toBe(false)
    expect(can.viewSourceReport('sale')).toBe(false)
  })
  it('cảnh báo lead chỉ cho leader và admin', () => {
    expect(can.viewLeadAlerts('sale_leader')).toBe(true)
    expect(can.viewLeadAlerts('admin')).toBe(true)
    expect(can.viewLeadAlerts('director')).toBe(false)
  })
})
