import { z } from 'zod'
import {
  CONSULT_STATUS_LABELS,
  POTENTIAL_LEVEL_LABELS,
  type ConsultStatus,
  type PotentialLevel,
} from '@/lib/labels'
import { isValidPhone } from '@/lib/phone'
import type { Database } from '@/types/database'

const consultStatuses = Object.keys(CONSULT_STATUS_LABELS) as [ConsultStatus, ...ConsultStatus[]]
const potentialLevels = Object.keys(POTENTIAL_LEVEL_LABELS) as [PotentialLevel, ...PotentialLevel[]]

const optionalText = (max: number) =>
  z.string().trim().max(max, `Tối đa ${max} ký tự`)

/** Giới hạn khớp với ràng buộc CHECK của bảng customers. */
export const customerFormSchema = z
  .object({
    full_name: z.string().trim().min(1, 'Nhập họ tên').max(120, 'Tối đa 120 ký tự'),
    phone: optionalText(30).refine((v) => v === '' || isValidPhone(v), 'Số điện thoại không hợp lệ'),
    email: optionalText(254).refine(
      (v) => v === '' || z.email().safeParse(v).success,
      'Email không hợp lệ',
    ),
    company_name: optionalText(200),
    job_title: optionalText(100),
    province: optionalText(100),
    need_summary: optionalText(1000),
    source_id: z.string().min(1, 'Chọn nguồn khách'),
    campaign: optionalText(200),
    consult_status: z.enum(consultStatuses),
    potential_level: z.enum(potentialLevels).or(z.literal('')),
    expected_close_date: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Ngày không hợp lệ'),
    marketing_consent: z.boolean(),
    /** Chỉ dùng khi leader/admin thêm khách. Rỗng = đưa vào kho chưa giao. */
    owner_id: z.string(),
  })
  .refine((v) => v.phone !== '' || v.email !== '', {
    message: 'Cần ít nhất số điện thoại hoặc email',
    path: ['phone'],
  })

export type CustomerFormValues = z.infer<typeof customerFormSchema>

export const emptyCustomerForm: CustomerFormValues = {
  full_name: '',
  phone: '',
  email: '',
  company_name: '',
  job_title: '',
  province: '',
  need_summary: '',
  source_id: '',
  campaign: '',
  consult_status: 'moi',
  potential_level: '',
  expected_close_date: '',
  marketing_consent: false,
  owner_id: '',
}

type CustomerUpdate = Database['public']['Tables']['customers']['Update']

const nullIfEmpty = (v: string) => (v === '' ? null : v)

/** Dữ liệu sửa khách: chỉ các cột người dùng được phép sửa (khớp GRANT UPDATE). */
export function toCustomerUpdate(v: CustomerFormValues): CustomerUpdate {
  return {
    full_name: v.full_name,
    phone: nullIfEmpty(v.phone),
    email: nullIfEmpty(v.email),
    company_name: nullIfEmpty(v.company_name),
    job_title: nullIfEmpty(v.job_title),
    province: nullIfEmpty(v.province),
    need_summary: nullIfEmpty(v.need_summary),
    source_id: v.source_id,
    campaign: nullIfEmpty(v.campaign),
    consult_status: v.consult_status,
    potential_level: v.potential_level === '' ? null : v.potential_level,
    expected_close_date: nullIfEmpty(v.expected_close_date),
    marketing_consent: v.marketing_consent,
  }
}

type CustomerInsert = Database['public']['Tables']['customers']['Insert']

/**
 * Dữ liệu thêm khách. Với sale, người phụ trách do trigger trong DB quyết định theo nguồn,
 * nên không gửi owner_id. Leader/admin chọn người phụ trách (hoặc để trống = kho).
 */
export function toCustomerInsert(v: CustomerFormValues, includeOwner: boolean): CustomerInsert {
  const base = { ...toCustomerUpdate(v), full_name: v.full_name }
  return includeOwner ? { ...base, owner_id: nullIfEmpty(v.owner_id) } : base
}
