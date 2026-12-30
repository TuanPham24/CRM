import type { Database } from '@/types/database'

type Enums = Database['public']['Enums']

export type AppRole = Enums['app_role']
export type ConsultStatus = Enums['consult_status']
export type PotentialLevel = Enums['potential_level']
export type ActivityType = Enums['activity_type']
export type DealStage = Enums['deal_stage']
export type DealLostReason = Enums['deal_lost_reason']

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

export const DEAL_LOST_REASON_LABELS: Record<DealLostReason, string> = {
  gia_cao: 'Giá cao',
  chon_doi_thu: 'Chọn đối thủ',
  het_nhu_cau: 'Hết nhu cầu',
  khong_lien_lac: 'Không liên lạc được',
  khac: 'Khác',
}

/** Giai đoạn sale tự chuyển qua lại được (trước khi báo Thắng/Thua). */
export const OPEN_DEAL_STAGES = ['moi', 'dang_tu_van', 'da_bao_gia', 'dam_phan'] as const satisfies readonly DealStage[]
export type OpenDealStage = (typeof OPEN_DEAL_STAGES)[number]

export function isOpenDealStage(stage: DealStage): stage is OpenDealStage {
  return (OPEN_DEAL_STAGES as readonly DealStage[]).includes(stage)
}

/** Danh sách [giá trị, nhãn] theo đúng thứ tự khai báo, dùng cho ô chọn. */
export function options<T extends string>(labels: Record<T, string>): Array<[T, string]> {
  return Object.entries(labels) as Array<[T, string]>
}
