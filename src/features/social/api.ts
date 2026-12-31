import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

export type SocialStatus = 'new' | 'converted' | 'ignored'

export type SocialContact = {
  id: string
  display_name: string | null
  first_message_excerpt: string | null
  first_message_at: string
  last_message_at: string
  message_count: number
  status: SocialStatus
  customer_id: string | null
  handled_at: string | null
  handled_note: string | null
}

export const PAGE_SIZE = 50

/** Lead Facebook (RLS: admin, leader, ban giám đốc). Phân trang 50 dòng. */
export function useSocialContacts(status: SocialStatus, page: number) {
  return useQuery({
    queryKey: ['social-contacts', status, page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const from = page * PAGE_SIZE
      const { data, error, count } = await supabase
        .from('social_contacts')
        .select(
          'id, display_name, first_message_excerpt, first_message_at, last_message_at, message_count, status, customer_id, handled_at, handled_note',
          { count: 'exact' },
        )
        .eq('status', status)
        .order('last_message_at', { ascending: false })
        .range(from, from + PAGE_SIZE - 1)
      if (error) throw error
      return { rows: data as SocialContact[], total: count ?? 0 }
    },
  })
}

export type ConvertValues = { full_name: string; phone: string; email: string; owner_id: string }

export function useConvertSocialContact() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, values }: { id: string; values: ConvertValues }) => {
      const { data, error } = await supabase.rpc('social_contact_convert', {
        p_contact_id: id,
        p_full_name: values.full_name,
        p_phone: values.phone,
        p_email: values.email,
        p_owner_id: values.owner_id || undefined,
      })
      if (error) throw error
      return data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['social-contacts'] })
      void queryClient.invalidateQueries({ queryKey: ['customers'] })
    },
  })
}

export function useIgnoreSocialContact() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, note }: { id: string; note: string }) => {
      const { error } = await supabase.rpc('social_contact_ignore', { p_contact_id: id, p_note: note })
      if (error) throw error
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['social-contacts'] }),
  })
}
