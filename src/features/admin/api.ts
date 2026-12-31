import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { AppRole } from '@/lib/labels'
import { supabase } from '@/lib/supabase'

/**
 * Màn hình quản trị chỉ gọi các hàm admin_* / lock_period / unlock_period có sẵn trong DB
 * (SECURITY DEFINER, tự kiểm tra người gọi là admin, ghi nhật ký). Không ghi thẳng vào bảng quyền.
 */

export type AdminUser = {
  id: string
  email: string
  full_name: string
  is_active: boolean
  deactivated_at: string | null
  created_at: string
  role: AppRole | null
  teams: Array<{ team_id: string; is_leader: boolean }>
}

/** Giới hạn danh sách người dùng (công ty nội bộ, vài trăm người là tối đa). */
export const USER_LIMIT = 500

export function useAdminUsers() {
  return useQuery({
    queryKey: ['admin', 'users'],
    queryFn: async (): Promise<AdminUser[]> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, email, full_name, is_active, deactivated_at, created_at, user_roles(role), team_members(team_id, is_leader)')
        .order('is_active', { ascending: false })
        .order('full_name')
        .range(0, USER_LIMIT - 1)
      if (error) throw error
      return data.map((p) => {
        const roles = p.user_roles as unknown as { role: AppRole } | Array<{ role: AppRole }> | null
        const role = Array.isArray(roles) ? (roles[0]?.role ?? null) : (roles?.role ?? null)
        return {
          id: p.id,
          email: p.email,
          full_name: p.full_name,
          is_active: p.is_active,
          deactivated_at: p.deactivated_at,
          created_at: p.created_at,
          role,
          teams: p.team_members,
        }
      })
    },
  })
}

export type Team = { id: string; name: string }

export function useTeams() {
  return useQuery({
    queryKey: ['admin', 'teams'],
    queryFn: async (): Promise<Team[]> => {
      const { data, error } = await supabase.from('teams').select('id, name').order('name')
      if (error) throw error
      return data
    },
  })
}

export type PeriodLock = {
  id: string
  period_month: string
  is_locked: boolean
  locked_at: string | null
  unlocked_at: string | null
}

export function usePeriodLocks() {
  return useQuery({
    queryKey: ['admin', 'period-locks'],
    queryFn: async (): Promise<PeriodLock[]> => {
      const { data, error } = await supabase
        .from('period_locks')
        .select('id, period_month, is_locked, locked_at, unlocked_at')
        .order('period_month', { ascending: false })
        .range(0, 59)
      if (error) throw error
      return data
    },
  })
}

export type Holiday = { id: string; holiday_date: string; name: string }

export function useHolidays(year: number) {
  return useQuery({
    queryKey: ['admin', 'holidays', year],
    queryFn: async (): Promise<Holiday[]> => {
      const { data, error } = await supabase
        .from('holidays')
        .select('id, holiday_date, name')
        .gte('holiday_date', `${year}-01-01`)
        .lte('holiday_date', `${year}-12-31`)
        .order('holiday_date')
      if (error) throw error
      return data
    },
  })
}

export type RoleChange = {
  id: string
  user_id: string
  action: 'set_role' | 'deactivate' | 'reactivate' | 'add_to_team' | 'remove_from_team' | 'create_team' | 'reset_password'
  old_value: string | null
  new_value: string | null
  reason: string | null
  created_at: string
  created_by: string
}

export function useRoleHistory() {
  return useQuery({
    queryKey: ['admin', 'role-history'],
    queryFn: async (): Promise<RoleChange[]> => {
      const { data, error } = await supabase
        .from('role_change_history')
        .select('id, user_id, action, old_value, new_value, reason, created_at, created_by')
        .order('created_at', { ascending: false })
        .range(0, 99)
      if (error) throw error
      return data as RoleChange[]
    },
  })
}

/** Lỗi trùng (23505) ở bảng quản trị: đổi thành thông báo riêng thay cho thông báo trùng khách. */
function duplicateAs(message: string) {
  return (e: unknown): never => {
    if ((e as { code?: string })?.code === '23505') throw { code: 'P0001', message }
    throw e
  }
}

function useAdminMutation<T>(fn: (args: T) => Promise<void>, keys: string[][]) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      for (const key of keys) void queryClient.invalidateQueries({ queryKey: key })
    },
  })
}

const rpcOrThrow = async (p: PromiseLike<{ error: unknown }>) => {
  const { error } = await p
  if (error) throw error
}

export function useSetUserRole() {
  return useAdminMutation(
    (a: { userId: string; role: AppRole; reason: string }) =>
      rpcOrThrow(supabase.rpc('admin_set_user_role', { p_user_id: a.userId, p_role: a.role, p_reason: a.reason })),
    [['admin']],
  )
}

export function useSetUserActive() {
  return useAdminMutation(
    (a: { userId: string; active: boolean; reason: string }) =>
      rpcOrThrow(supabase.rpc('admin_set_user_active', { p_user_id: a.userId, p_active: a.active, p_reason: a.reason })),
    [['admin']],
  )
}

export function useCreateTeam() {
  return useAdminMutation(
    (a: { name: string }) =>
      rpcOrThrow(supabase.rpc('admin_create_team', { p_name: a.name })).catch(duplicateAs('Tên nhóm đã tồn tại')),
    [['admin']],
  )
}

export function useAddTeamMember() {
  return useAdminMutation(
    (a: { teamId: string; userId: string; isLeader: boolean }) =>
      rpcOrThrow(
        supabase.rpc('admin_add_team_member', { p_team_id: a.teamId, p_user_id: a.userId, p_is_leader: a.isLeader }),
      ),
    [['admin']],
  )
}

export function useRemoveTeamMember() {
  return useAdminMutation(
    (a: { teamId: string; userId: string }) =>
      rpcOrThrow(supabase.rpc('admin_remove_team_member', { p_team_id: a.teamId, p_user_id: a.userId })),
    [['admin']],
  )
}

export function useLockPeriod() {
  return useAdminMutation(
    (a: { month: string; reason: string; lock: boolean }) =>
      rpcOrThrow(
        supabase.rpc(a.lock ? 'lock_period' : 'unlock_period', { p_month: a.month, p_reason: a.reason }),
      ),
    [['admin', 'period-locks'], ['reports'], ['revenue-month-for']],
  )
}

export function useAddHoliday() {
  return useAdminMutation(
    async (a: { date: string; name: string }) => {
      const { error } = await supabase.from('holidays').insert({ holiday_date: a.date, name: a.name })
      if (error) duplicateAs('Ngày này đã có trong danh sách nghỉ')(error)
    },
    [['admin', 'holidays'], ['reports', 'lead-alerts']],
  )
}

export function useDeleteHoliday() {
  return useAdminMutation(
    async (a: { id: string }) => {
      const { data, error } = await supabase.from('holidays').delete().eq('id', a.id).select('id')
      if (error) throw error
      if (data.length === 0) throw { code: '42501' }
    },
    [['admin', 'holidays'], ['reports', 'lead-alerts']],
  )
}

export type CreateUserValues = {
  email: string
  full_name: string
  role: 'sale' | 'sale_leader' | 'director' | 'marketing'
  team_id: string | null
}
export type CreatedUser = { user_id: string; email: string; temp_password: string }

/**
 * Tạo tài khoản qua Edge Function admin-create-user (chỉ admin; function tự kiểm tra quyền).
 * Mật khẩu tạm chỉ trả về một lần, không lưu vào cache.
 */
export function useCreateUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (values: CreateUserValues): Promise<CreatedUser> => {
      const { data, error } = await supabase.functions.invoke<CreatedUser>('admin-create-user', { body: values })
      if (error) {
        const ctx = (error as { context?: unknown }).context
        const body =
          ctx instanceof Response ? ((await ctx.json().catch(() => ({}))) as { error?: string; message?: string }) : {}
        if (body.error === 'setup_failed') {
          throw { code: 'P0001', message: `Đã tạo tài khoản nhưng chưa gán được vai trò: ${body.message ?? ''}. Hãy gán vai trò thủ công.` }
        }
        throw { code: body.error === 'forbidden' ? '42501' : (body.error ?? 'unknown') }
      }
      if (!data) throw { code: 'unknown' }
      return data
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'role-history'] })
    },
  })
}

/** Lỗi trả về từ Edge Function: lấy mã lỗi ngắn trong body. */
async function functionErrorBody(error: unknown): Promise<{ error?: string; message?: string }> {
  const ctx = (error as { context?: unknown }).context
  return ctx instanceof Response ? ((await ctx.json().catch(() => ({}))) as { error?: string; message?: string }) : {}
}

/**
 * Admin đặt lại mật khẩu tạm cho nhân viên (không áp dụng cho admin). Phiên cũ của người đó bị đăng xuất,
 * lần đăng nhập tới bắt đổi mật khẩu. Mật khẩu tạm chỉ trả về một lần, không lưu vào cache.
 */
export function useResetPassword() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (userId: string): Promise<{ temp_password: string }> => {
      const { data, error } = await supabase.functions.invoke<{ temp_password: string }>('admin-create-user', {
        body: { action: 'reset_password', user_id: userId },
      })
      if (error) {
        const body = await functionErrorBody(error)
        if (body.error === 'reset_rejected') throw { code: 'P0001', message: body.message ?? '' }
        throw { code: body.error === 'forbidden' ? '42501' : (body.error ?? 'unknown') }
      }
      if (!data) throw { code: 'unknown' }
      return data
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['admin', 'role-history'] }),
  })
}

export type LeadForm = {
  id: string
  name: string
  source_id: string
  campaign: string | null
  require_consent: boolean
  consent_text_version: string | null
  key_hint: string
  is_active: boolean
  received_count: number
  last_received_at: string | null
  created_at: string
  source: { name: string } | null
}

export type LeadFormValues = {
  name: string
  source_id: string
  campaign: string
  require_consent: boolean
  consent_text_version: string
}

/** Form website / Google Form (chỉ admin đọc được, RLS). */
export function useLeadForms() {
  return useQuery({
    queryKey: ['admin', 'lead-forms'],
    queryFn: async (): Promise<LeadForm[]> => {
      const { data, error } = await supabase
        .from('lead_forms')
        .select(
          'id, name, source_id, campaign, require_consent, consent_text_version, key_hint, is_active, received_count, last_received_at, created_at, source:lead_sources(name)',
        )
        .order('created_at', { ascending: false })
        .limit(200)
      if (error) throw error
      return (data ?? []) as unknown as LeadForm[]
    },
  })
}

/** Tạo form; mã khóa chỉ trả về lần này. */
export function useCreateLeadForm() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (v: LeadFormValues): Promise<{ id: string; key: string }> => {
      const { data, error } = await supabase.rpc('admin_create_lead_form', {
        p_name: v.name,
        p_source_id: v.source_id,
        p_campaign: v.campaign,
        p_require_consent: v.require_consent,
        p_consent_text_version: v.consent_text_version,
      })
      if (error) throw error
      return data as { id: string; key: string }
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['admin', 'lead-forms'] }),
  })
}

export function useSetLeadFormActive() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ form, active }: { form: LeadForm; active: boolean }) => {
      const { error } = await supabase.rpc('admin_update_lead_form', {
        p_id: form.id,
        p_name: form.name,
        p_source_id: form.source_id,
        p_campaign: form.campaign ?? '',
        p_require_consent: form.require_consent,
        p_consent_text_version: form.consent_text_version ?? '',
        p_is_active: active,
      })
      if (error) throw error
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['admin', 'lead-forms'] }),
  })
}

/** Đổi mã khóa (mã cũ hết hiệu lực ngay); mã mới chỉ trả về lần này. */
export function useRotateLeadFormKey() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string): Promise<string> => {
      const { data, error } = await supabase.rpc('admin_rotate_lead_form_key', { p_id: id })
      if (error) throw error
      return data as string
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['admin', 'lead-forms'] }),
  })
}
