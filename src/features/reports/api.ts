import { useQuery } from '@tanstack/react-query'
import type { ConsultStatus } from '@/lib/labels'
import { supabase } from '@/lib/supabase'
import type { RevenueRow, SourceRow } from './compute'

/**
 * Doanh số theo tháng × người (hàm DB tự lọc phạm vi: sale chỉ của mình,
 * leader mình + nhóm, director/admin tất cả). Kỳ = tháng ghi nhận doanh số.
 */
export function useRevenueSummary(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: ['reports', 'revenue', from, to],
    enabled: enabled && !!from && !!to,
    queryFn: async (): Promise<RevenueRow[]> => {
      const { data, error } = await supabase.rpc('revenue_summary', { p_from: from, p_to: to })
      if (error) throw error
      return data
    },
  })
}

export type MyRank = { rank_position: number; total_people: number; revenue: number; deals_won: number }

/** Xếp hạng của chính mình ("Bạn đứng thứ X/Y"), không có thông tin người khác. */
export function useMyRank(month: string, enabled: boolean) {
  return useQuery({
    queryKey: ['reports', 'my-rank', month],
    enabled: enabled && !!month,
    queryFn: async (): Promise<MyRank | null> => {
      const { data, error } = await supabase.rpc('my_revenue_rank', { p_month: month })
      if (error) throw error
      return data[0] ?? null
    },
  })
}

/** Tên người (qua RLS của profiles: leader thấy thành viên nhóm, director/admin thấy tất cả). */
export function useProfileNames(ids: string[]) {
  const key = [...new Set(ids)].sort()
  return useQuery({
    queryKey: ['profiles', 'names', key],
    enabled: key.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Record<string, string>> => {
      const { data, error } = await supabase.from('profiles').select('id, full_name').in('id', key)
      if (error) throw error
      return Object.fromEntries(data.map((p) => [p.id, p.full_name]))
    },
  })
}

export type SourceDimension = 'source' | 'campaign'

/** Số liệu tổng hợp ẩn danh theo nguồn / chiến dịch (schema reporting). */
export function useSourcePerformance(from: string, to: string, dimension: SourceDimension, enabled = true) {
  return useQuery({
    queryKey: ['reports', 'source', from, to, dimension],
    enabled: enabled && !!from && !!to,
    queryFn: async (): Promise<SourceRow[]> => {
      const { data, error } = await supabase
        .schema('reporting')
        .rpc('source_performance', { p_from: from, p_to: to, p_dimension: dimension })
      if (error) throw error
      return data
    },
  })
}

export type LeadAlert = {
  customer_id: string
  owner_id: string
  alert_type: 'chua_lien_he' | 'cham_soc_cham'
  since: string
  working_days: number
  customer: { full_name: string; consult_status: ConsultStatus } | null
  owner_name: string | null
}

/** Tối đa số cảnh báo tải mỗi lần (hàm DB giới hạn 200). */
export const ALERT_LIMIT = 200

/**
 * Cảnh báo lead cho leader/admin: quá 3 ngày làm việc chưa liên hệ, hoặc 7 ngày không chăm sóc.
 * Hàm DB chỉ trả id; tên khách / người phụ trách lấy lại qua RLS.
 */
export function useLeadAlerts(enabled: boolean) {
  return useQuery({
    queryKey: ['reports', 'lead-alerts'],
    enabled,
    queryFn: async (): Promise<LeadAlert[]> => {
      const { data, error } = await supabase.rpc('lead_alerts', { p_limit: ALERT_LIMIT })
      if (error) throw error
      if (data.length === 0) return []
      const customerIds = data.map((a) => a.customer_id)
      const ownerIds = [...new Set(data.map((a) => a.owner_id))]
      const [customers, owners] = await Promise.all([
        supabase.from('customers').select('id, full_name, consult_status').in('id', customerIds),
        supabase.from('profiles').select('id, full_name').in('id', ownerIds),
      ])
      if (customers.error) throw customers.error
      if (owners.error) throw owners.error
      const cMap = new Map(customers.data.map((c) => [c.id, c]))
      const oMap = new Map(owners.data.map((o) => [o.id, o.full_name]))
      return data.map((a) => ({
        ...a,
        alert_type: a.alert_type as LeadAlert['alert_type'],
        customer: cMap.get(a.customer_id) ?? null,
        owner_name: oMap.get(a.owner_id) ?? null,
      }))
    },
  })
}
