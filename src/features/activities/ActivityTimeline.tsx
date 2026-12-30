import { zodResolver } from '@hookform/resolvers/zod'
import { useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { toUserMessage } from '@/lib/errors'
import { formatDateTime } from '@/lib/format'
import { ACTIVITY_TYPE_LABELS, options } from '@/lib/labels'
import { ACTIVITY_LIMIT, useActivities, useAddActivity, type Activity } from './api'
import { activityFormSchema, nowVnLocal, type ActivityFormValues } from './schema'

const schema = activityFormSchema()

function ActivityForm({
  customerId,
  correcting,
  onCancelCorrect,
}: {
  customerId: string
  correcting: Activity | null
  onCancelCorrect: () => void
}) {
  const add = useAddActivity(customerId)
  const form = useForm<ActivityFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { activity_type: 'ghi_chu', content: '', occurred_at: nowVnLocal() },
  })
  const { errors, isSubmitting } = form.formState

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await add.mutateAsync({ values, correctsId: correcting?.id ?? null })
      toast.success(correcting ? 'Đã thêm ghi chú đính chính' : 'Đã thêm ghi chú')
      form.reset({ activity_type: 'ghi_chu', content: '', occurred_at: nowVnLocal() })
      onCancelCorrect()
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3 rounded-lg border bg-muted/30 p-3">
      {correcting && (
        <Alert>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Đính chính ghi chú lúc {formatDateTime(correcting.occurred_at)}. Ghi chú cũ vẫn được giữ
              nguyên.
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={onCancelCorrect}>
              Bỏ đính chính
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="activity_type">Loại</Label>
          <NativeSelect id="activity_type" {...form.register('activity_type')}>
            {options(ACTIVITY_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="occurred_at">Thời điểm</Label>
          <Input
            id="occurred_at"
            type="datetime-local"
            aria-invalid={!!errors.occurred_at}
            {...form.register('occurred_at')}
          />
          {errors.occurred_at && <p className="text-sm text-destructive">{errors.occurred_at.message}</p>}
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="content">Nội dung tư vấn</Label>
        <Textarea
          id="content"
          rows={3}
          placeholder="Khách quan tâm gì, đã trao đổi gì, hẹn bước tiếp theo…"
          aria-invalid={!!errors.content}
          {...form.register('content')}
        />
        {errors.content && <p className="text-sm text-destructive">{errors.content.message}</p>}
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Ghi chú đã lưu không sửa hay xóa được.</p>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Đang lưu…' : 'Lưu ghi chú'}
        </Button>
      </div>
    </form>
  )
}

export function ActivityTimeline({ customerId, canAdd }: { customerId: string; canAdd: boolean }) {
  const query = useActivities(customerId)
  const [correcting, setCorrecting] = useState<Activity | null>(null)
  const formRef = useRef<HTMLDivElement>(null)
  const byId = useMemo(() => new Map((query.data ?? []).map((a) => [a.id, a])), [query.data])

  const startCorrect = (a: Activity) => {
    setCorrecting(a)
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  return (
    <div className="space-y-4">
      {canAdd && (
        <div ref={formRef}>
          <ActivityForm customerId={customerId} correcting={correcting} onCancelCorrect={() => setCorrecting(null)} />
        </div>
      )}

      {query.isError && (
        <Alert variant="destructive">
          <AlertDescription>{toUserMessage(query.error)}</AlertDescription>
        </Alert>
      )}
      {query.isPending && <p className="text-sm text-muted-foreground">Đang tải lịch sử chăm sóc…</p>}
      {query.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">Chưa có ghi chú nào.</p>
      )}

      <ol className="space-y-3">
        {query.data?.map((a) => {
          const original = a.corrects_activity_id ? byId.get(a.corrects_activity_id) : undefined
          return (
            <li key={a.id} className="rounded-lg border bg-background p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge variant="secondary">{ACTIVITY_TYPE_LABELS[a.activity_type]}</Badge>
                {a.corrects_activity_id && (
                  <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900">
                    Đính chính{original ? ` ghi chú ${formatDateTime(original.occurred_at)}` : ''}
                  </Badge>
                )}
                <span className="tabular-nums text-muted-foreground">{formatDateTime(a.occurred_at)}</span>
                <span className="text-muted-foreground">· {a.author_name ?? 'Người dùng khác'}</span>
                {canAdd && (
                  <Button variant="ghost" size="sm" className="ml-auto h-7" onClick={() => startCorrect(a)}>
                    Đính chính
                  </Button>
                )}
              </div>
              <p className="mt-2 text-sm whitespace-pre-wrap">{a.content}</p>
            </li>
          )
        })}
      </ol>
      {query.data?.length === ACTIVITY_LIMIT && (
        <p className="text-xs text-muted-foreground">Đang hiển thị {ACTIVITY_LIMIT} ghi chú gần nhất.</p>
      )}
    </div>
  )
}
