import { zodResolver } from '@hookform/resolvers/zod'
import { Copy, KeyRound, Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useLeadSources } from '@/features/customers/api'
import { toUserMessage } from '@/lib/errors'
import { formatDateTime } from '@/lib/format'
import { WEBSITE_LEAD_URL } from '@/lib/supabase'
import {
  useCreateLeadForm,
  useLeadForms,
  useRotateLeadFormKey,
  useSetLeadFormActive,
  type LeadForm,
  type LeadFormValues,
} from './api'

const schema = z.object({
  name: z.string().trim().min(1, 'Nhập tên form').max(120, 'Tối đa 120 ký tự'),
  source_id: z.string().min(1, 'Chọn nguồn'),
  campaign: z.string().trim().max(200, 'Tối đa 200 ký tự'),
  require_consent: z.boolean(),
  consent_text_version: z.string().trim().max(100, 'Tối đa 100 ký tự'),
})

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Đã sao chép')
  } catch {
    toast.error('Không sao chép được, hãy chép tay')
  }
}

function CopyField({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input readOnly value={value} className={mono ? 'font-mono text-xs' : undefined} />
        <Button type="button" variant="outline" size="icon" aria-label={`Sao chép ${label.toLowerCase()}`} onClick={() => void copy(value)}>
          <Copy className="size-4" />
        </Button>
      </div>
    </div>
  )
}

/** Hiện mã khóa đúng một lần, kèm địa chỉ nhận lead để dán vào Apps Script. */
function KeyDialog({ title, keyValue, onClose }: { title: string; keyValue: string; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Mã khóa chỉ hiện một lần. Dán vào Script Properties của Google Sheet theo hướng dẫn trong
            docs/runbook-google-form.md. Không gửi mã qua nhóm chat chung; nghi bị lộ thì bấm “Đổi mã khóa”.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <CopyField label="Địa chỉ nhận lead (CRM_URL)" value={WEBSITE_LEAD_URL} mono />
          <CopyField label="Mã khóa (CRM_KEY)" value={keyValue} mono />
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Xong</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function CreateLeadFormDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (key: string) => void }) {
  const sources = useLeadSources()
  const create = useCreateLeadForm()
  const website = sources.data?.find((s) => s.name.startsWith('Website'))
  const form = useForm<LeadFormValues>({
    resolver: zodResolver(schema),
    values: { name: '', source_id: website?.id ?? '', campaign: '', require_consent: true, consent_text_version: '' },
  })
  const { errors, isSubmitting } = form.formState

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      const res = await create.mutateAsync(v)
      onCreated(res.key)
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  })

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Thêm form nhận lead</DialogTitle>
          <DialogDescription>Mỗi Google Form / form website dùng một mã khóa riêng. Khách mới vào kho cho leader phân bổ.</DialogDescription>
        </DialogHeader>
        <form id="lead-form-create" onSubmit={onSubmit} noValidate className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="lf-name">Tên form<span className="text-destructive">*</span></Label>
            <Input id="lf-name" placeholder="Ví dụ: Đăng ký workshop tháng 1" aria-invalid={!!errors.name} {...form.register('name')} />
            {errors.name && <p className="text-sm text-destructive">{errors.name.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lf-source">Nguồn khách<span className="text-destructive">*</span></Label>
            <NativeSelect id="lf-source" {...form.register('source_id')}>
              <option value="">Chọn nguồn…</option>
              {sources.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </NativeSelect>
            {errors.source_id && <p className="text-sm text-destructive">{errors.source_id.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lf-campaign">Chiến dịch mặc định</Label>
            <Input id="lf-campaign" {...form.register('campaign')} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lf-consent-version">Phiên bản chính sách bảo mật</Label>
            <Input id="lf-consent-version" placeholder="Ví dụ: v1-12/2026" {...form.register('consent_text_version')} />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4" {...form.register('require_consent')} />
            <span>
              Bắt buộc khách tick ô đồng ý (khuyến nghị theo Luật Bảo vệ dữ liệu cá nhân). Câu trả lời không tick sẽ bị từ chối.
            </span>
          </label>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" form="lead-form-create" disabled={isSubmitting}>
            {isSubmitting ? 'Đang tạo…' : 'Tạo form'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Quản trị > Form website: form Google / website gửi lead vào kho. */
export function LeadFormsSection() {
  const forms = useLeadForms()
  const setActive = useSetLeadFormActive()
  const rotate = useRotateLeadFormKey()
  const [creating, setCreating] = useState(false)
  const [shownKey, setShownKey] = useState<{ title: string; key: string } | null>(null)

  async function onToggle(f: LeadForm) {
    try {
      await setActive.mutateAsync({ form: f, active: !f.is_active })
      toast.success(f.is_active ? 'Đã tắt form' : 'Đã bật form')
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  }

  async function onRotate(f: LeadForm) {
    try {
      const key = await rotate.mutateAsync(f.id)
      setShownKey({ title: `Mã khóa mới: ${f.name}`, key })
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Mỗi câu trả lời mới của Google Form được Apps Script gửi vào CRM: khách mới vào kho để leader phân bổ, khách đã có
          (trùng SĐT/email) không bị sửa. Hướng dẫn gắn: docs/runbook-google-form.md.
        </p>
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-4" />
          Thêm form
        </Button>
      </div>

      {forms.isError && (
        <Alert variant="destructive">
          <AlertDescription>{toUserMessage(forms.error)}</AlertDescription>
        </Alert>
      )}

      <div className="overflow-x-auto rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Form</TableHead>
              <TableHead>Nguồn / chiến dịch</TableHead>
              <TableHead>Đã nhận</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {forms.data?.map((f) => (
              <TableRow key={f.id} className={f.is_active ? undefined : 'text-muted-foreground'}>
                <TableCell>
                  <div className="font-medium">{f.name}</div>
                  <div className="text-xs text-muted-foreground">
                    Mã khóa …{f.key_hint}
                    {f.require_consent ? ' · bắt buộc đồng ý' : ''}
                  </div>
                </TableCell>
                <TableCell className="text-sm">
                  {f.source?.name ?? '—'}
                  {f.campaign && <div className="text-xs text-muted-foreground">{f.campaign}</div>}
                </TableCell>
                <TableCell className="text-sm whitespace-nowrap">
                  {f.received_count.toLocaleString('vi-VN')}
                  {f.last_received_at && <div className="text-xs text-muted-foreground">{formatDateTime(f.last_received_at)}</div>}
                </TableCell>
                <TableCell>
                  {f.is_active ? <Badge variant="secondary">Đang nhận</Badge> : <Badge variant="outline">Đã tắt</Badge>}
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="outline" onClick={() => void onRotate(f)} disabled={rotate.isPending}>
                      <KeyRound className="size-4" />
                      Đổi mã khóa
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => void onToggle(f)} disabled={setActive.isPending}>
                      {f.is_active ? 'Tắt' : 'Bật'}
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {forms.isPending && (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  Đang tải…
                </TableCell>
              </TableRow>
            )}
            {!forms.isPending && forms.data?.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  Chưa có form nào. Bấm “Thêm form” để lấy mã khóa.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {creating && (
        <CreateLeadFormDialog
          onClose={() => setCreating(false)}
          onCreated={(key) => {
            setCreating(false)
            setShownKey({ title: 'Đã tạo form', key })
          }}
        />
      )}
      {shownKey && <KeyDialog title={shownKey.title} keyValue={shownKey.key} onClose={() => setShownKey(null)} />}
    </div>
  )
}
