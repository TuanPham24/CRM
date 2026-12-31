import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { DealLostReason, DealStage } from '@/lib/labels'
import { supabase } from '@/lib/supabase'
import { toDealInsert, toDealUpdate, type DealFormValues } from './schema'

export const DEALS_PAGE_SIZE = 25

/** Cột cho danh sách deal. Tên khách lấy qua RLS của customers (null nếu không còn quyền xem khách). */
const DEAL_COLUMNS =
  'id, customer_id, title, service_id, stage, expected_close_date, list_amount, discount_amount, vat_rate_percent, amount, vat_amount, total_amount, contract_signed_date, revenue_month, owner_id, credited_to, submitted_at, lost_reason, lost_note, updated_at, customer:customers(full_name), owner:profiles!deals_owner_id_fkey(full_name, email), service:deal_services(name)'

export type Deal = {
  id: string
  customer_id: string
  title: string
  service_id: string | null
  stage: DealStage
  expected_close_date: string | null
  list_amount: number
  discount_amount: number
  vat_rate_percent: number
  amount: number | null
  vat_amount: number | null
  total_amount: number | null
  contract_signed_date: string | null
  revenue_month: string | null
  owner_id: string | null
  credited_to: string | null
  submitted_at: string | null
  lost_reason: DealLostReason | null
  lost_note: string | null
  updated_at: string
  customer: { full_name: string } | null
  owner: { full_name: string; email: string } | null
  service: { name: string } | null
}

/** '' = tất cả; 'dang_mo' = các giai đoạn còn mở. */
export type DealStageFilter = DealStage | 'dang_mo' | ''

export type DealFilters = { stage: DealStageFilter; page: number }

export function useDeals(filters: DealFilters) {
  return useQuery({
    queryKey: ['deals', 'list', filters],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<{ rows: Deal[]; total: number }> => {
      let q = supabase.from('deals').select(DEAL_COLUMNS, { count: 'exact' }).is('deleted_at', null)
      if (filters.stage === 'dang_mo') q = q.in('stage', ['moi', 'dang_tu_van', 'da_bao_gia', 'dam_phan'])
      else if (filters.stage) q = q.eq('stage', filters.stage)
      const from = filters.page * DEALS_PAGE_SIZE
      const { data, error, count } = await q
        .order(filters.stage === 'cho_duyet' ? 'submitted_at' : 'updated_at', {
          ascending: filters.stage === 'cho_duyet',
        })
        .order('id')
        .range(from, from + DEALS_PAGE_SIZE - 1)
      if (error) throw error
      return { rows: (data ?? []) as unknown as Deal[], total: count ?? 0 }
    },
  })
}

/** Deal của một khách (RLS quyết định người xem thấy deal nào). */
export function useCustomerDeals(customerId: string) {
  return useQuery({
    queryKey: ['deals', 'by-customer', customerId],
    queryFn: async (): Promise<Deal[]> => {
      const { data, error } = await supabase
        .from('deals')
        .select(DEAL_COLUMNS)
        .eq('customer_id', customerId)
        .is('deleted_at', null)
        .order('updated_at', { ascending: false })
        .range(0, 49)
      if (error) throw error
      return data as unknown as Deal[]
    },
  })
}

/** Số deal đang chờ người xem duyệt (leader/admin). */
export function usePendingApprovalCount(enabled: boolean, excludeOwnerId?: string) {
  return useQuery({
    queryKey: ['deals', 'pending-count', excludeOwnerId ?? null],
    enabled,
    queryFn: async () => {
      let q = supabase
        .from('deals')
        .select('id', { count: 'exact', head: true })
        .eq('stage', 'cho_duyet')
        .is('deleted_at', null)
      // Leader không tự duyệt deal của mình nên không đếm.
      if (excludeOwnerId) q = q.neq('owner_id', excludeOwnerId)
      const { count, error } = await q
      if (error) throw error
      return count ?? 0
    },
  })
}

export type DealService = { id: string; name: string }

export function useDealServices() {
  return useQuery({
    queryKey: ['deal-services'],
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<DealService[]> => {
      const { data, error } = await supabase
        .from('deal_services')
        .select('id, name')
        .eq('is_active', true)
        .order('sort_order')
      if (error) throw error
      return data
    },
  })
}

/** Tháng sẽ ghi doanh số nếu ký ngày `date` (tháng đầu tiên còn mở kể từ tháng ký). */
export function useRevenueMonthFor(date: string) {
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date)
  return useQuery({
    queryKey: ['revenue-month-for', date],
    enabled: valid,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase.rpc('revenue_month_for', { p_date: date })
      if (error) throw error
      return data
    },
  })
}

function useInvalidateDeals() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['deals'] })
    void queryClient.invalidateQueries({ queryKey: ['customers'] })
  }
}

export function useCreateDeal(customerId: string) {
  const onSuccess = useInvalidateDeals()
  return useMutation({
    mutationFn: async (values: DealFormValues) => {
      const { error } = await supabase.from('deals').insert(toDealInsert(customerId, values))
      if (error) throw error
    },
    onSuccess,
  })
}

export function useUpdateDeal(id: string) {
  const onSuccess = useInvalidateDeals()
  return useMutation({
    mutationFn: async (values: DealFormValues) => {
      const { data, error } = await supabase.from('deals').update(toDealUpdate(values)).eq('id', id).select('id')
      if (error) throw error
      // RLS chặn sửa thì PostgREST trả 0 dòng chứ không báo lỗi.
      if (data.length === 0) throw { code: '42501' }
    },
    onSuccess,
  })
}

export function useSubmitDealWon() {
  const onSuccess = useInvalidateDeals()
  return useMutation({
    mutationFn: async ({ id, signedDate }: { id: string; signedDate: string }) => {
      const { error } = await supabase.rpc('submit_deal_won', { p_deal_id: id, p_contract_signed_date: signedDate })
      if (error) throw error
    },
    onSuccess,
  })
}

export function useApproveDeal() {
  const onSuccess = useInvalidateDeals()
  return useMutation({
    mutationFn: async ({ id, signedDate }: { id: string; signedDate: string }) => {
      const { error } = await supabase.rpc('approve_deal', { p_deal_id: id, p_contract_signed_date: signedDate })
      if (error) throw error
    },
    onSuccess,
  })
}

export function useRejectDeal() {
  const onSuccess = useInvalidateDeals()
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const { error } = await supabase.rpc('reject_deal', { p_deal_id: id, p_reason: reason })
      if (error) throw error
    },
    onSuccess,
  })
}

export function useMarkDealLost() {
  const onSuccess = useInvalidateDeals()
  return useMutation({
    mutationFn: async ({ id, reason, note }: { id: string; reason: DealLostReason; note: string }) => {
      const { error } = await supabase.rpc('mark_deal_lost', {
        p_deal_id: id,
        p_lost_reason: reason,
        ...(note ? { p_note: note } : {}),
      })
      if (error) throw error
    },
    onSuccess,
  })
}
