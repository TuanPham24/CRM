import { useQueryClient } from '@tanstack/react-query'
import { Download, FileUp } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCurrentUser } from '@/features/auth/auth-context'
import { useAssignableUsers } from '@/features/customers/api'
import { toUserMessage } from '@/lib/errors'
import { checkDuplicates, MAX_IMPORT_ROWS, runImport, useImportSources, type ImportResult } from './api'
import {
  buildRows,
  guessMapping,
  IMPORT_FIELDS,
  isImportable,
  ROW_ERROR_LABELS,
  templateCsv,
  type ColumnMapping,
  type ImportFieldKey,
  type ParsedRow,
} from './import-rows'
import { readSheetFile, SheetReadError } from './sheet-reader'

type Step =
  | { kind: 'pick' }
  | { kind: 'map'; fileName: string; rows: string[][] }
  | { kind: 'preview'; fileName: string; parsed: ParsedRow[] }
  | { kind: 'running'; total: number; done: number }
  | { kind: 'done'; result: ImportResult; total: number }

const PREVIEW_LIMIT = 300

function rowStatus(r: ParsedRow): { label: string; tone: 'ok' | 'warn' | 'error' } {
  if (r.errors.length > 0) return { label: r.errors.map((e) => ROW_ERROR_LABELS[e]).join(', '), tone: 'error' }
  if (r.duplicate === 'existing') return { label: 'Trùng khách đã có, bỏ qua', tone: 'warn' }
  if (r.duplicate === 'file') return { label: 'Trùng dòng trước trong file, bỏ qua', tone: 'warn' }
  if (r.source_unrecognized) return { label: `Hợp lệ (nguồn “${r.source_unrecognized}” lạ, dùng nguồn mặc định)`, tone: 'ok' }
  return { label: 'Hợp lệ', tone: 'ok' }
}

function downloadText(fileName: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * Import khách từ Excel/CSV (admin, trưởng nhóm sale).
 * File được đọc ngay trong trình duyệt; chỉ dòng hợp lệ, không trùng mới được gửi lên sau khi bấm xác nhận.
 */
export function ImportSection() {
  const me = useCurrentUser()
  const queryClient = useQueryClient()
  const sources = useImportSources()
  const assignees = useAssignableUsers(true)
  const [step, setStep] = useState<Step>({ kind: 'pick' })
  const [defaultSourceId, setDefaultSourceId] = useState('')
  const [ownerId, setOwnerId] = useState('')
  const [mapping, setMapping] = useState<ColumnMapping | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [onlyProblems, setOnlyProblems] = useState(false)

  const reset = () => {
    setStep({ kind: 'pick' })
    setMapping(null)
    setError(null)
    setOnlyProblems(false)
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setBusy(true)
    try {
      const rows = await readSheetFile(file)
      if (rows.length < 2) throw new SheetReadError('File không có dòng dữ liệu nào (dòng 1 phải là tiêu đề cột)')
      if (rows.length - 1 > MAX_IMPORT_ROWS) throw new SheetReadError(`Mỗi lần import tối đa ${MAX_IMPORT_ROWS} dòng. Hãy chia nhỏ file.`)
      setMapping(guessMapping(rows[0] ?? []))
      setStep({ kind: 'map', fileName: file.name, rows })
    } catch (e) {
      setError(e instanceof SheetReadError ? e.message : 'Không đọc được file')
    } finally {
      setBusy(false)
    }
  }

  const onPreview = async () => {
    if (step.kind !== 'map' || !mapping) return
    setError(null)
    setBusy(true)
    try {
      const firstPass = buildRows(step.rows, mapping, sources.data ?? [])
      const phones = [...new Set(firstPass.map((r) => r.phone_normalized).filter((x): x is string => !!x))]
      const emails = [...new Set(firstPass.map((r) => r.email_normalized).filter((x): x is string => !!x))]
      const existing = await checkDuplicates(phones, emails)
      setStep({ kind: 'preview', fileName: step.fileName, parsed: buildRows(step.rows, mapping, sources.data ?? [], existing) })
    } catch (e) {
      setError(toUserMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const onImport = async () => {
    if (step.kind !== 'preview') return
    const rows = step.parsed.filter(isImportable)
    setError(null)
    setStep({ kind: 'running', total: rows.length, done: 0 })
    try {
      const result = await runImport(
        { fileName: step.fileName, rows, defaultSourceId, ownerId: ownerId || null },
        (done) => setStep({ kind: 'running', total: rows.length, done }),
      )
      setStep({ kind: 'done', result, total: rows.length })
      void queryClient.invalidateQueries({ queryKey: ['customers'] })
    } catch (e) {
      setError(`${toUserMessage(e)}. Các lô đã gửi trước đó vẫn được lưu; kiểm tra danh sách khách trước khi import lại.`)
      setStep({ kind: 'pick' })
    }
  }

  const summary = useMemo(() => {
    if (step.kind !== 'preview') return null
    const p = step.parsed
    return {
      total: p.length,
      ok: p.filter(isImportable).length,
      errors: p.filter((r) => r.errors.length > 0).length,
      existing: p.filter((r) => r.errors.length === 0 && r.duplicate === 'existing').length,
      inFile: p.filter((r) => r.errors.length === 0 && r.duplicate === 'file').length,
      defaultedSource: p.filter((r) => isImportable(r) && r.source_unrecognized).length,
    }
  }, [step])

  return (
    <div className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {step.kind === 'pick' && (
        <div className="space-y-4 rounded-lg border bg-background p-4">
          <p className="text-sm text-muted-foreground">
            Dòng 1 của file là tiêu đề cột. Cần ít nhất cột họ tên và SĐT hoặc email. Khách trùng SĐT/email với khách đã
            có sẽ được bỏ qua, không ghi đè.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => downloadText('mau-import-khach.csv', templateCsv())}>
            <Download className="size-4" />
            Tải file mẫu
          </Button>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="imp-source">Nguồn mặc định</Label>
              <NativeSelect id="imp-source" value={defaultSourceId} onChange={(e) => setDefaultSourceId(e.target.value)}>
                <option value="">Chọn nguồn</option>
                {(sources.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
              <p className="text-xs text-muted-foreground">Dùng cho dòng không có cột “Nguồn”.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="imp-owner">Giao cho</Label>
              <NativeSelect id="imp-owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                <option value="">Đưa vào kho (leader phân bổ sau)</option>
                {(assignees.data ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name || u.email}
                    {u.id === me.id ? ' (bạn)' : ''}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="imp-file">File Excel (.xlsx) hoặc CSV</Label>
            <Input
              id="imp-file"
              type="file"
              accept=".xlsx,.csv"
              disabled={!defaultSourceId || busy}
              onChange={(e) => {
                void onFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            {!defaultSourceId && <p className="text-xs text-muted-foreground">Chọn nguồn mặc định trước.</p>}
          </div>
        </div>
      )}

      {step.kind === 'map' && mapping && (
        <div className="space-y-4 rounded-lg border bg-background p-4">
          <div>
            <h3 className="font-medium">Ghép cột: {step.fileName}</h3>
            <p className="text-sm text-muted-foreground">
              {step.rows.length - 1} dòng. Hệ thống đã tự đoán cột theo tiêu đề, kiểm tra lại trước khi xem trước.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {IMPORT_FIELDS.map((f) => (
              <div key={f.key} className="space-y-1">
                <Label htmlFor={`map-${f.key}`}>
                  {f.label}
                  {'required' in f && f.required ? ' *' : ''}
                </Label>
                <NativeSelect
                  id={`map-${f.key}`}
                  value={mapping[f.key]}
                  onChange={(e) => setMapping({ ...mapping, [f.key as ImportFieldKey]: Number(e.target.value) })}
                >
                  <option value={-1}>Không dùng</option>
                  {(step.rows[0] ?? []).map((h, i) => (
                    <option key={i} value={i}>
                      {h || `Cột ${i + 1}`}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={reset}>
              Chọn file khác
            </Button>
            <Button type="button" disabled={mapping.full_name < 0 || busy} onClick={() => void onPreview()}>
              {busy ? 'Đang kiểm tra…' : 'Xem trước'}
            </Button>
          </div>
        </div>
      )}

      {step.kind === 'preview' && summary && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge variant="secondary">{summary.ok} dòng hợp lệ sẽ được nhập</Badge>
            {summary.errors > 0 && <Badge variant="destructive">{summary.errors} dòng lỗi</Badge>}
            {summary.existing > 0 && <Badge variant="outline">{summary.existing} trùng khách đã có</Badge>}
            {summary.inFile > 0 && <Badge variant="outline">{summary.inFile} trùng trong file</Badge>}
          </div>
          {summary.defaultedSource > 0 && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {summary.defaultedSource} dòng có nguồn không khớp danh sách nguồn của CRM, sẽ dùng nguồn mặc định. Muốn giữ
              chữ gốc thì quay lại bước ghép cột và ghép cột đó vào “Chiến dịch”.
            </p>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
            Chỉ hiện dòng lỗi / trùng
          </label>
          <PreviewTable rows={step.parsed.filter((r) => !onlyProblems || !isImportable(r))} />
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={reset}>
              Hủy
            </Button>
            <Button type="button" disabled={summary.ok === 0} onClick={() => void onImport()}>
              <FileUp className="size-4" />
              Nhập {summary.ok} khách
            </Button>
          </div>
        </div>
      )}

      {step.kind === 'running' && (
        <div className="rounded-lg border bg-background p-4" role="status">
          Đang nhập… {step.done}/{step.total} dòng
        </div>
      )}

      {step.kind === 'done' && (
        <div className="space-y-3 rounded-lg border bg-background p-4" role="status">
          <h3 className="font-medium">Đã import xong</h3>
          <ul className="list-inside list-disc text-sm">
            <li>Thêm mới: {step.result.inserted} khách</li>
            {step.result.duplicate > 0 && <li>Bỏ qua vì trùng (có người vừa thêm trước): {step.result.duplicate}</li>}
            {step.result.errors.length > 0 && (
              <li>
                Lỗi:{' '}
                {step.result.errors
                  .slice(0, 50)
                  .map((e) => `dòng ${e.row_number} (${ROW_ERROR_LABELS[e.code as keyof typeof ROW_ERROR_LABELS] ?? 'không hợp lệ'})`)
                  .join(', ')}
              </li>
            )}
          </ul>
          <Button type="button" onClick={reset}>
            Import file khác
          </Button>
        </div>
      )}
    </div>
  )
}

function PreviewTable({ rows }: { rows: ParsedRow[] }) {
  const shown = rows.slice(0, PREVIEW_LIMIT)
  return (
    <div className="space-y-1">
      <div className="max-h-[60vh] overflow-auto rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">Dòng</TableHead>
              <TableHead>Họ tên</TableHead>
              <TableHead>SĐT</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Trạng thái</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((r) => {
              const s = rowStatus(r)
              return (
                <TableRow key={r.row_number}>
                  <TableCell className="tabular-nums">{r.row_number}</TableCell>
                  <TableCell>{r.full_name || '—'}</TableCell>
                  <TableCell>{r.phone || '—'}</TableCell>
                  <TableCell>{r.email || '—'}</TableCell>
                  <TableCell
                    className={s.tone === 'error' ? 'text-destructive' : s.tone === 'warn' ? 'text-amber-700 dark:text-amber-400' : undefined}
                  >
                    {s.label}
                  </TableCell>
                </TableRow>
              )
            })}
            {shown.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="h-16 text-center text-muted-foreground">
                  Không có dòng nào.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {rows.length > PREVIEW_LIMIT && (
        <p className="text-xs text-muted-foreground">Đang hiện {PREVIEW_LIMIT}/{rows.length} dòng.</p>
      )}
    </div>
  )
}
