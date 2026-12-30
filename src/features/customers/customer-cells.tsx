import { Link, useLocation } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { CONSULT_STATUS_LABELS, type ConsultStatus } from '@/lib/labels'
import { cn } from '@/lib/utils'
import type { CustomerListItem } from './api'

const STATUS_STYLES: Record<ConsultStatus, string> = {
  moi: 'border-sky-200 bg-sky-50 text-sky-800',
  da_goi: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  dang_tu_van: 'border-violet-200 bg-violet-50 text-violet-800',
  da_bao_gia: 'border-amber-200 bg-amber-50 text-amber-900',
  hen_lai: 'border-orange-200 bg-orange-50 text-orange-900',
  chot: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  khong_tiem_nang: 'border-zinc-200 bg-zinc-100 text-zinc-600',
}

export function ConsultStatusBadge({ status }: { status: ConsultStatus }) {
  return (
    <Badge variant="outline" className={cn('whitespace-nowrap', STATUS_STYLES[status])}>
      {CONSULT_STATUS_LABELS[status]}
    </Badge>
  )
}

export function CustomerNameCell({ customer }: { customer: CustomerListItem }) {
  const location = useLocation()
  return (
    <div className="min-w-40">
      <Link
        to={`/khach-hang/${customer.id}`}
        // Giữ bộ lọc hiện tại để nút "Danh sách khách" quay lại đúng chỗ.
        state={{ from: location.pathname + location.search }}
        className="font-medium hover:underline"
      >
        {customer.full_name}
      </Link>
      {(customer.company_name || customer.email) && (
        <div className="max-w-64 truncate text-xs text-muted-foreground">
          {customer.company_name || customer.email}
        </div>
      )}
    </div>
  )
}
