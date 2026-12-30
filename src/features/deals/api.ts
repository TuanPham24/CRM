import { useQuery } from '@tanstack/react-query'
import type { DealStage } from '@/lib/labels'
import { supabase } from '@/lib/supabase'

export type CustomerDeal = {
  id: string
  title: string
  stage: DealStage
  amount: number | null
  contract_signed_date: string | null
  updated_at: string
}

/** Deal của một khách (RLS quyết định người xem thấy deal nào). */
export function useCustomerDeals(customerId: string) {
  return useQuery({
    queryKey: ['deals', 'by-customer', customerId],
    queryFn: async (): Promise<CustomerDeal[]> => {
      const { data, error } = await supabase
        .from('deals')
        .select('id, title, stage, amount, contract_signed_date, updated_at')
        .eq('customer_id', customerId)
        .is('deleted_at', null)
        .order('updated_at', { ascending: false })
        .range(0, 49)
      if (error) throw error
      return data
    },
  })
}
