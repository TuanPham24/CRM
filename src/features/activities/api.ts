import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ActivityType } from '@/lib/labels'
import { supabase } from '@/lib/supabase'
import { vnLocalToIso, type ActivityFormValues } from './schema'

export type Activity = {
  id: string
  activity_type: ActivityType
  content: string
  occurred_at: string
  created_at: string
  created_by: string | null
  corrects_activity_id: string | null
  /** Tên người ghi nếu người xem có quyền xem hồ sơ người đó. */
  author_name: string | null
}

/** Giới hạn số ghi chú tải mỗi lần (phân trang theo yêu cầu vùng 🔒 2). */
export const ACTIVITY_LIMIT = 100

export function useActivities(customerId: string) {
  return useQuery({
    queryKey: ['activities', customerId],
    queryFn: async (): Promise<Activity[]> => {
      const { data, error } = await supabase
        .from('activities')
        .select('id, activity_type, content, occurred_at, created_at, created_by, corrects_activity_id')
        .eq('customer_id', customerId)
        .order('occurred_at', { ascending: false })
        .order('created_at', { ascending: false })
        .range(0, ACTIVITY_LIMIT - 1)
      if (error) throw error

      // created_by trỏ tới auth.users nên lấy tên qua profiles (chịu RLS: chỉ thấy người được phép).
      const ids = [...new Set(data.map((a) => a.created_by).filter((v): v is string => !!v))]
      const names = new Map<string, string>()
      if (ids.length > 0) {
        const profiles = await supabase.from('profiles').select('id, full_name').in('id', ids)
        if (profiles.error) throw profiles.error
        for (const p of profiles.data) names.set(p.id, p.full_name)
      }
      return data.map((a) => ({ ...a, author_name: a.created_by ? names.get(a.created_by) ?? null : null }))
    },
  })
}

export function useAddActivity(customerId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ values, correctsId }: { values: ActivityFormValues; correctsId: string | null }) => {
      const { error } = await supabase.from('activities').insert({
        customer_id: customerId,
        activity_type: values.activity_type,
        content: values.content,
        occurred_at: vnLocalToIso(values.occurred_at),
        corrects_activity_id: correctsId,
      })
      if (error) throw error
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['activities', customerId] })
      // Ghi chú mới cập nhật last_activity_at của khách.
      void queryClient.invalidateQueries({ queryKey: ['customers'] })
    },
  })
}
