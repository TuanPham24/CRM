import { z } from 'zod'
import { ACTIVITY_TYPE_LABELS, type ActivityType } from '@/lib/labels'

const activityTypes = Object.keys(ACTIVITY_TYPE_LABELS) as [ActivityType, ...ActivityType[]]

/** Giới hạn khớp ràng buộc bảng activities (nội dung 1–5000 ký tự, không ở tương lai). */
export function activityFormSchema(now: () => Date = () => new Date()) {
  return z.object({
    activity_type: z.enum(activityTypes),
    content: z.string().trim().min(1, 'Nhập nội dung').max(5000, 'Tối đa 5000 ký tự'),
    /** "yyyy-MM-ddTHH:mm" theo giờ Việt Nam (ô datetime-local). */
    occurred_at: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Thời điểm không hợp lệ')
      .refine((v) => new Date(vnLocalToIso(v)) <= now(), 'Thời điểm không được ở tương lai'),
  })
}

export type ActivityFormValues = z.infer<ReturnType<typeof activityFormSchema>>

/** "2026-12-30T09:05" (giờ VN) -> ISO có múi giờ +07:00, không phụ thuộc múi giờ máy. */
export function vnLocalToIso(local: string): string {
  return `${local}:00+07:00`
}

/** Thời điểm hiện tại theo giờ VN, dạng "yyyy-MM-ddTHH:mm" cho ô datetime-local. */
export function nowVnLocal(now: Date = new Date()): string {
  const vn = new Date(now.getTime() + 7 * 60 * 60_000)
  return vn.toISOString().slice(0, 16)
}
