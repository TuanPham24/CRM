import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { toUserMessage } from '@/lib/errors'
import { ROLE_LABELS } from '@/lib/labels'
import {
  useAddTeamMember,
  useAdminUsers,
  useCreateTeam,
  useRemoveTeamMember,
  useTeams,
  type AdminUser,
  type Team,
} from './api'

function AddMemberForm({ team, candidates }: { team: Team; candidates: AdminUser[] }) {
  const add = useAddTeamMember()
  const [userId, setUserId] = useState('')
  const [isLeader, setIsLeader] = useState(false)
  const selected = candidates.find((u) => u.id === userId)

  const submit = async () => {
    if (!userId) return
    try {
      await add.mutateAsync({ teamId: team.id, userId, isLeader })
      toast.success('Đã thêm vào nhóm')
      setUserId('')
      setIsLeader(false)
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-2 border-t pt-3">
      <div className="min-w-56 flex-1 space-y-1.5">
        <Label htmlFor={`add-${team.id}`}>Thêm thành viên</Label>
        <NativeSelect id={`add-${team.id}`} value={userId} onChange={(e) => setUserId(e.target.value)}>
          <option value="">Chọn sale hoặc leader</option>
          {candidates.map((u) => (
            <option key={u.id} value={u.id}>
              {u.full_name || u.email} ({u.role ? ROLE_LABELS[u.role] : ''})
            </option>
          ))}
        </NativeSelect>
      </div>
      <label className="flex h-9 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={isLeader}
          disabled={selected?.role !== 'sale_leader'}
          onChange={(e) => setIsLeader(e.target.checked)}
        />
        Làm leader nhóm
      </label>
      <Button size="sm" onClick={submit} disabled={!userId || add.isPending}>
        <Plus className="size-4" />
        Thêm
      </Button>
    </div>
  )
}

/** Nhóm sale: leader xem được khách và doanh số của thành viên nhóm mình. */
export function TeamsSection() {
  const teams = useTeams()
  const users = useAdminUsers()
  const create = useCreateTeam()
  const remove = useRemoveTeamMember()
  const [name, setName] = useState('')

  const all = users.data ?? []
  const eligible = all.filter((u) => u.is_active && (u.role === 'sale' || u.role === 'sale_leader'))

  const createTeam = async () => {
    const n = name.trim()
    if (!n) return
    if (n.length > 100) return toast.error('Tên nhóm tối đa 100 ký tự')
    try {
      await create.mutateAsync({ name: n })
      toast.success('Đã tạo nhóm')
      setName('')
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  }

  const removeMember = async (team: Team, user: AdminUser) => {
    try {
      await remove.mutateAsync({ teamId: team.id, userId: user.id })
      toast.success('Đã bỏ khỏi nhóm')
    } catch (e) {
      toast.error(toUserMessage(e))
    }
  }

  return (
    <div className="space-y-4">
      <Alert>
        <AlertDescription>
          Leader xem được khách, deal và doanh số của mọi thành viên trong nhóm mình làm leader. Hiện công ty dùng 1 nhóm
          chung cho toàn bộ sale; khi chia nhóm chỉ cần xếp lại thành viên ở đây. Mọi thay đổi được ghi nhật ký.
        </AlertDescription>
      </Alert>

      <div className="flex max-w-md items-end gap-2">
        <div className="flex-1 space-y-1.5">
          <Label htmlFor="new-team">Tạo nhóm mới</Label>
          <Input id="new-team" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="Tên nhóm" />
        </div>
        <Button onClick={createTeam} disabled={!name.trim() || create.isPending}>
          <Plus className="size-4" />
          Tạo
        </Button>
      </div>

      {(teams.isError || users.isError) && (
        <Alert variant="destructive">
          <AlertDescription>{toUserMessage(teams.error ?? users.error)}</AlertDescription>
        </Alert>
      )}
      {(teams.isPending || users.isPending) && <p className="text-sm text-muted-foreground">Đang tải…</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        {(teams.data ?? []).map((team) => {
          const members = all.filter((u) => u.teams.some((t) => t.team_id === team.id))
          const memberIds = new Set(members.map((m) => m.id))
          return (
            <Card key={team.id}>
              <CardHeader>
                <CardTitle className="text-base">
                  {team.name} <span className="font-normal text-muted-foreground">({members.length})</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {members.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Chưa có thành viên.</p>
                ) : (
                  <ul className="divide-y">
                    {members.map((m) => {
                      const leader = m.teams.find((t) => t.team_id === team.id)?.is_leader
                      return (
                        <li key={m.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                          <span className={m.is_active ? undefined : 'text-muted-foreground line-through'}>
                            {m.full_name || m.email}
                          </span>
                          <span className="flex items-center gap-2">
                            {leader && <Badge>Leader</Badge>}
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label={`Bỏ ${m.full_name || m.email} khỏi nhóm ${team.name}`}
                              onClick={() => removeMember(team, m)}
                              disabled={remove.isPending}
                            >
                              <X className="size-4" />
                            </Button>
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                )}
                <AddMemberForm team={team} candidates={eligible.filter((u) => !memberIds.has(u.id))} />
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
