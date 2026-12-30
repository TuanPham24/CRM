import type { Database } from '@/types/database'

type Enums = Database['public']['Enums']

export type AppRole = Enums['app_role']
export type ConsultStatus = Enums['consult_status']
export type PotentialLevel = Enums['potential_level']
export type ActivityType = Enums['activity_type']
export type DealStage = Enums['deal_stage']

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: 'Quản trị',
  director: 'Ban giám đốc',
  sale_leader: 'Trưởng nhóm sale',
  sale: 'Sale',
  marketing: 'Marketing',
}

export const CONSULT_STATUS_LABELS: Record<ConsultStatus, string> = {
  moi: 'Mới',
  da_goi: 'Đã gọi',
  dang_tu_van: 'Đang tư vấn',
  da_bao_gia: 'Đã báo giá',
  hen_lai: 'Hẹn lại',
  chot: 'Chốt',
  khong_tiem_nang: 'Không tiềm năng',
}

export const POTENTIAL_LEVEL_LABELS: Record<PotentialLevel, string> = {
  cao: 'Cao',
  trung_binh: 'Trung bình',
  thap: 'Thấp',
}

export const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  ghi_chu: 'Ghi chú',
  cuoc_goi: 'Cuộc gọi',
  gap_mat: 'Gặp mặt',
  email: 'Email',
  tin_nhan: 'Tin nhắn',
  khac: 'Khác',
}

export const DEAL_STAGE_LABELS: Record<DealStage, string> = {
  moi: 'Mới',
  dang_tu_van: 'Đang tư vấn',
  da_bao_gia: 'Đã gửi báo giá',
  dam_phan: 'Đàm phán',
  cho_duyet: 'Chờ duyệt',
  thang: 'Thắng',
  thua: 'Thua',
}

/** Danh sách [giá trị, nhãn] theo đúng thứ tự khai báo, dùng cho ô chọn. */
export function options<T extends string>(labels: Record<T, string>): Array<[T, string]> {
  return Object.entries(labels) as Array<[T, string]>
}
