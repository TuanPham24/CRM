import type { AppRole } from '@/lib/labels'

/**
 * Quyền hiển thị ở giao diện. Đây CHỈ để ẩn/hiện nút cho dễ dùng;
 * quyền thật do RLS và hàm trong database quyết định.
 */
type Role = AppRole | null

const has = (role: Role, allowed: AppRole[]) => role != null && allowed.includes(role)

export const can = {
  /** Xem danh sách/chi tiết khách. Marketing không có quyền xem dữ liệu khách. */
  viewCustomers: (role: Role) => has(role, ['admin', 'director', 'sale_leader', 'sale']),
  /** Thêm/sửa khách. Ban giám đốc chỉ xem. */
  editCustomers: (role: Role) => has(role, ['admin', 'sale_leader', 'sale']),
  /** Thêm ghi chú tư vấn. */
  addActivity: (role: Role) => has(role, ['admin', 'sale_leader', 'sale']),
  /** Giao/chuyển/thu hồi khách cho người khác. */
  transferCustomer: (role: Role) => has(role, ['admin', 'sale_leader']),
  /** Sale trả khách của mình về kho. */
  returnCustomer: (role: Role) => has(role, ['sale']),
  /** Xem danh sách deal (RLS lọc theo phạm vi). */
  viewDeals: (role: Role) => has(role, ['admin', 'director', 'sale_leader', 'sale']),
  /** Tạo / sửa deal đang mở, báo Thắng / Thua. */
  editDeals: (role: Role) => has(role, ['admin', 'sale_leader', 'sale']),
  /** Duyệt / từ chối deal chờ duyệt. */
  approveDeals: (role: Role) => has(role, ['admin', 'sale_leader']),
  /** Doanh số (DB lọc phạm vi: sale của mình, leader nhóm, director/admin tất cả). */
  viewRevenue: (role: Role) => has(role, ['admin', 'director', 'sale_leader', 'sale']),
  /** Xếp hạng "Bạn đứng thứ X/Y". */
  viewMyRank: (role: Role) => has(role, ['sale', 'sale_leader']),
  /** Doanh số từng người. */
  viewRevenueByPerson: (role: Role) => has(role, ['admin', 'director', 'sale_leader']),
  /** Báo cáo tổng hợp ẩn danh theo nguồn / chiến dịch. */
  viewSourceReport: (role: Role) => has(role, ['admin', 'director', 'sale_leader', 'marketing']),
  /** Cảnh báo lead quá hạn chăm sóc. */
  viewLeadAlerts: (role: Role) => has(role, ['admin', 'sale_leader']),
  /** Import khách từ Excel/CSV. */
  importCustomers: (role: Role) => has(role, ['admin', 'sale_leader']),
  /** Xuất danh sách khách ra Excel (có ghi nhật ký). */
  exportCustomers: (role: Role) => has(role, ['admin', 'director']),
  /** Trang Nhập / xuất dữ liệu. */
  viewDataTools: (role: Role) => has(role, ['admin', 'sale_leader', 'director']),
  /** Xem lead Facebook (người nhắn tin vào fanpage). */
  viewSocialLeads: (role: Role) => has(role, ['admin', 'sale_leader', 'director']),
  /** Tạo khách / bỏ qua lead Facebook. */
  handleSocialLeads: (role: Role) => has(role, ['admin', 'sale_leader']),
  /** Quản trị: người dùng, vai trò, nhóm, khóa sổ tháng, ngày nghỉ. */
  manageSystem: (role: Role) => has(role, ['admin']),
  /** Có ít nhất một báo cáo. */
  viewReports: (role: Role) => has(role, ['admin', 'director', 'sale_leader', 'sale', 'marketing']),
}

type DealRef = { stage: string; owner_id: string | null }

/** Thao tác hiển thị cho 1 deal (DB vẫn kiểm tra lại quyền khi thực hiện). */
export function dealActions(user: { id: string; role: Role }, deal: DealRef) {
  const open = ['moi', 'dang_tu_van', 'da_bao_gia', 'dam_phan'].includes(deal.stage)
  const mine = deal.owner_id != null && deal.owner_id === user.id
  const canWork =
    can.editDeals(user.role) && (user.role === 'admin' || user.role === 'sale_leader' || mine)
  const canDecide =
    deal.stage === 'cho_duyet' &&
    can.approveDeals(user.role) &&
    // Leader không tự duyệt deal của chính mình (admin duyệt).
    (user.role === 'admin' || !mine)
  return {
    edit: open && canWork,
    won: open && canWork && deal.owner_id != null,
    lost: open && canWork,
    approve: canDecide,
  }
}
