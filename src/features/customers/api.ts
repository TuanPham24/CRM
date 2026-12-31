import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ConsultStatus, PotentialLevel } from '@/lib/labels'
import { supabase } from '@/lib/supabase'
import type { CustomerFormValues } from './schema'
import { toCustomerInsert, toCustomerUpdate } from './schema'

export const PAGE_SIZE = 25
/** search_customers trả tối đa 100 dòng mỗi lần (giới hạn trong DB). */
export const SEARCH_LIMIT = 100

export type CustomerFilters = {
  search: string
  status: ConsultStatus | ''
  potential: PotentialLevel | ''
  /** '' = tất cả trong phạm vi; 'kho' = chưa giao; uuid = người phụ trách. Chỉ leader/admin dùng. */
  owner: string
  page: number
}

/** Chỉ lấy các cột cần cho bảng danh sách (không lấy ghi chú, địa chỉ…). */
const LIST_COLUMNS =
  'id, full_name, phone, email, company_name, consult_status, potential_level, owner_id, updated_at, last_activity_at, owner:profiles!customers_owner_id_fkey(full_name, email)'

export type CustomerListItem = {
  id: string
  full_name: string
  phone: string | null
  email: string | null
  company_name: string | null
  consult_status: ConsultStatus
  potential_level: PotentialLevel | null
  owner_id: string | null
  updated_at: string
  last_activity_at: string | null
  owner: { full_name: string; email: string } | null
}

export type CustomerListResult = {
  rows: CustomerListItem[]
  /** Tổng số dòng khớp bộ lọc. */
  total: number
  /** true khi đang tìm kiếm và có thể còn kết quả ngoài 100 dòng đầu. */
  truncated: boolean
}

async function fetchCustomers(f: CustomerFilters): Promise<CustomerListResult> {
  const search = f.search.trim()

  if (search) {
    // Tìm kiếm không dấu: hàm DB trả tối đa 100 dòng khớp nhất (RLS vẫn áp dụng),
    // lọc và phân trang phần còn lại ở đây.
    let q = supabase
      .rpc('search_customers', { p_query: search, p_limit: SEARCH_LIMIT, p_offset: 0 })
      .select(LIST_COLUMNS)
    if (f.status) q = q.eq('consult_status', f.status)
    if (f.potential) q = q.eq('potential_level', f.potential)
    if (f.owner === 'kho') q = q.is('owner_id', null)
    else if (f.owner) q = q.eq('owner_id', f.owner)
    const { data, error } = await q
    if (error) throw error
    const all = (data ?? []) as unknown as CustomerListItem[]
    const from = f.page * PAGE_SIZE
    return {
      rows: all.slice(from, from + PAGE_SIZE),
      total: all.length,
      truncated: all.length >= SEARCH_LIMIT,
    }
  }

  let q = supabase
    .from('customers')
    .select(LIST_COLUMNS, { count: 'exact' })
    .is('deleted_at', null)
  if (f.status) q = q.eq('consult_status', f.status)
  if (f.potential) q = q.eq('potential_level', f.potential)
  if (f.owner === 'kho') q = q.is('owner_id', null)
  else if (f.owner) q = q.eq('owner_id', f.owner)
  const from = f.page * PAGE_SIZE
  const { data, error, count } = await q
    .order('updated_at', { ascending: false })
    .order('id')
    .range(from, from + PAGE_SIZE - 1)
  if (error) throw error
  return { rows: (data ?? []) as unknown as CustomerListItem[], total: count ?? 0, truncated: false }
}

export function useCustomers(filters: CustomerFilters) {
  return useQuery({
    queryKey: ['customers', 'list', filters],
    queryFn: () => fetchCustomers(filters),
    placeholderData: keepPreviousData,
  })
}

export type LeadSource = { id: string; name: string; is_self_sourced: boolean }

export function useLeadSources() {
  return useQuery({
    queryKey: ['lead-sources'],
    queryFn: async (): Promise<LeadSource[]> => {
      const { data, error } = await supabase
        .from('lead_sources')
        .select('id, name, is_self_sourced')
        .eq('is_active', true)
        .order('sort_order')
      if (error) throw error
      return data
    },
    staleTime: 10 * 60_000,
  })
}

export type AssignableUser = { id: string; full_name: string; email: string }

/**
 * Người có thể nhận khách (sale/leader đang hoạt động) mà người gọi xem được qua RLS:
 * leader thấy mình + thành viên nhóm, admin thấy tất cả.
 * Database vẫn kiểm tra lại khi giao/chuyển.
 */
export function useAssignableUsers(enabled: boolean) {
  return useQuery({
    queryKey: ['assignable-users'],
    enabled,
    queryFn: async (): Promise<AssignableUser[]> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email, user_roles!inner(role)')
        .eq('is_active', true)
        .in('user_roles.role', ['sale', 'sale_leader'])
        .order('full_name')
      if (error) throw error
      return data.map(({ id, full_name, email }) => ({ id, full_name, email }))
    },
    staleTime: 5 * 60_000,
  })
}

export function useCreateCustomer() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ values, includeOwner }: { values: CustomerFormValues; includeOwner: boolean }) => {
      // Không dùng .select() sau insert: leader/admin có thể đưa khách vào kho hoặc giao cho người
      // ngoài phạm vi đọc của mình, đọc lại có thể bị RLS chặn.
      const { error } = await supabase.from('customers').insert(toCustomerInsert(values, includeOwner))
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['customers'] }),
  })
}

export function useUpdateCustomer(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (values: CustomerFormValues) => {
      const { data, error } = await supabase
        .from('customers')
        .update(toCustomerUpdate(values))
        .eq('id', id)
        .select('id')
      if (error) throw error
      // RLS chặn sửa thì PostgREST trả 0 dòng chứ không báo lỗi.
      if (data.length === 0) throw { code: '42501' }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['customers'] }),
  })
}

const DETAIL_COLUMNS =
  'id, full_name, phone, email, company_name, job_title, province, need_summary, source_id, campaign, collected_at, legal_basis, marketing_consent, consent_at, unsubscribed_at, consult_status, potential_level, expected_close_date, owner_id, assigned_at, last_activity_at, created_at, updated_at, owner:profiles!customers_owner_id_fkey(full_name, email), source:lead_sources(name)'

export type CustomerDetail = {
  id: string
  full_name: string
  phone: string | null
  email: string | null
  company_name: string | null
  job_title: string | null
  province: string | null
  need_summary: string | null
  source_id: string | null
  campaign: string | null
  collected_at: string
  legal_basis: 'consent' | 'contract'
  marketing_consent: boolean
  consent_at: string | null
  unsubscribed_at: string | null
  consult_status: ConsultStatus
  potential_level: PotentialLevel | null
  expected_close_date: string | null
  owner_id: string | null
  assigned_at: string | null
  last_activity_at: string | null
  created_at: string
  updated_at: string
  owner: { full_name: string; email: string } | null
  source: { name: string } | null
}

/** Chi tiết 1 khách. null = không có hoặc người xem không có quyền (RLS). */
export function useCustomer(id: string) {
  return useQuery({
    queryKey: ['customers', 'detail', id],
    queryFn: async (): Promise<CustomerDetail | null> => {
      const { data, error } = await supabase
        .from('customers')
        .select(DETAIL_COLUMNS)
        .eq('id', id)
        .is('deleted_at', null)
        .maybeSingle()
      if (error) throw error
      return data as unknown as CustomerDetail | null
    },
  })
}

/**
 * Giao / chuyển / thu hồi / trả khách qua hàm transfer_customer trong DB
 * (DB kiểm tra quyền, ghi ownership_history). newOwnerId = null: đưa về kho.
 */
export function useTransferCustomer(customerId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ newOwnerId, reason }: { newOwnerId: string | null; reason: string }) => {
      const { error } = await supabase.rpc('transfer_customer', {
        p_customer_id: customerId,
        // Type sinh tự động chưa đánh dấu tham số này nullable; hàm SQL nhận NULL = về kho.
        p_new_owner_id: newOwnerId as string,
        p_reason: reason,
      })
      if (error) throw error
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['customers'] })
      void queryClient.invalidateQueries({ queryKey: ['deals'] })
    },
  })
}

export const BULK_TRANSFER_MAX = 200

/**
 * Giao / chuyển / thu hồi nhiều khách một lần (leader, admin). DB kiểm tra quyền từng khách,
 * ghi ownership_history từng khách và 1 dòng audit_log cho cả lô. Lỗi ở 1 khách => cả lô không đổi.
 */
export function useTransferCustomersBulk() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ ids, newOwnerId, reason }: { ids: string[]; newOwnerId: string | null; reason: string }) => {
      const { data, error } = await supabase.rpc('transfer_customers_bulk', {
        p_customer_ids: ids,
        // NULL = thu hồi về kho (type sinh tự động chưa đánh dấu nullable).
        p_new_owner_id: newOwnerId as string,
        p_reason: reason,
      })
      if (error) throw error
      return data as { transferred: number; skipped: number }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['customers'] })
      void queryClient.invalidateQueries({ queryKey: ['deals'] })
    },
  })
}
