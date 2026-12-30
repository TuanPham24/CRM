import { Check, MoreHorizontal, Pencil, Trophy, X, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useCurrentUser } from '@/features/auth/auth-context'
import { dealActions } from '@/features/auth/permissions'
import { DEAL_STAGE_LABELS, type DealStage } from '@/lib/labels'
import type { Deal } from './api'
import { DealLostDialog, DealRejectDialog, DealWonDialog } from './DealDecisionDialogs'
import { DealFormDialog } from './DealFormDialog'

const STAGE_VARIANT: Record<DealStage, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  moi: 'outline',
  dang_tu_van: 'secondary',
  da_bao_gia: 'secondary',
  dam_phan: 'secondary',
  cho_duyet: 'outline',
  thang: 'default',
  thua: 'destructive',
}

export function DealStageBadge({ stage }: { stage: DealStage }) {
  return (
    <Badge
      variant={STAGE_VARIANT[stage]}
      className={stage === 'cho_duyet' ? 'border-amber-500 text-amber-700' : undefined}
    >
      {DEAL_STAGE_LABELS[stage]}
    </Badge>
  )
}

type Dialog = 'edit' | 'won' | 'lost' | 'approve' | 'reject' | null

/** Nút thao tác cho 1 deal: duyệt/từ chối hiện thẳng; các thao tác khác trong menu. */
export function DealActions({ deal }: { deal: Deal }) {
  const user = useCurrentUser()
  const allowed = dealActions(user, deal)
  const [dialog, setDialog] = useState<Dialog>(null)
  const close = (open: boolean) => !open && setDialog(null)

  if (!allowed.edit && !allowed.won && !allowed.lost && !allowed.approve) return null

  return (
    <div className="flex items-center justify-end gap-1">
      {allowed.approve && (
        <>
          <Button size="sm" onClick={() => setDialog('approve')}>
            <Check className="size-4" />
            Duyệt
          </Button>
          <Button size="sm" variant="outline" onClick={() => setDialog('reject')}>
            <X className="size-4" />
            Từ chối
          </Button>
        </>
      )}
      {(allowed.edit || allowed.won || allowed.lost) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" aria-label={`Thao tác với deal ${deal.title}`}>
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {allowed.edit && (
              <DropdownMenuItem onSelect={() => setDialog('edit')}>
                <Pencil className="size-4" />
                Sửa deal
              </DropdownMenuItem>
            )}
            {allowed.won && (
              <DropdownMenuItem onSelect={() => setDialog('won')}>
                <Trophy className="size-4" />
                Báo thắng
              </DropdownMenuItem>
            )}
            {allowed.lost && (
              <DropdownMenuItem variant="destructive" onSelect={() => setDialog('lost')}>
                <XCircle className="size-4" />
                Báo thua
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {dialog === 'edit' && <DealFormDialog mode="edit" deal={deal} open onOpenChange={close} />}
      {dialog === 'won' && <DealWonDialog mode="submit" deal={deal} open onOpenChange={close} />}
      {dialog === 'approve' && <DealWonDialog mode="approve" deal={deal} open onOpenChange={close} />}
      {dialog === 'reject' && <DealRejectDialog deal={deal} open onOpenChange={close} />}
      {dialog === 'lost' && <DealLostDialog deal={deal} open onOpenChange={close} />}
    </div>
  )
}
