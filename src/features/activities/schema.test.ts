import { describe, expect, it } from 'vitest'
import { activityFormSchema, nowVnLocal, vnLocalToIso } from './schema'

const now = new Date('2026-12-30T03:00:00Z') // 10:00 giờ VN
const schema = activityFormSchema(() => now)

describe('activityFormSchema', () => {
  it('chấp nhận ghi chú hợp lệ, kể cả ghi bù trong quá khứ', () => {
    expect(schema.safeParse({ activity_type: 'cuoc_goi', content: 'Gọi tư vấn', occurred_at: '2026-12-29T15:30' }).success).toBe(true)
  })

  it('bắt buộc nội dung và chặn quá 5000 ký tự', () => {
    expect(schema.safeParse({ activity_type: 'ghi_chu', content: '   ', occurred_at: '2026-12-30T09:00' }).success).toBe(false)
    expect(schema.safeParse({ activity_type: 'ghi_chu', content: 'a'.repeat(5001), occurred_at: '2026-12-30T09:00' }).success).toBe(false)
  })

  it('chặn thời điểm ở tương lai (theo giờ VN)', () => {
    const r = schema.safeParse({ activity_type: 'ghi_chu', content: 'x', occurred_at: '2026-12-30T10:30' })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]?.message).toBe('Thời điểm không được ở tương lai')
  })
})

describe('chuyển giờ VN', () => {
  it('gắn múi giờ +07:00', () => {
    expect(new Date(vnLocalToIso('2026-12-30T10:00')).toISOString()).toBe('2026-12-30T03:00:00.000Z')
  })

  it('lấy giờ hiện tại theo giờ VN', () => {
    expect(nowVnLocal(now)).toBe('2026-12-30T10:00')
  })
})
