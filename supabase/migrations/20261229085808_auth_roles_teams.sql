-- T2: Tài khoản & phân quyền (vùng 🔒 1).
-- Hồ sơ nhân viên, vai trò (do admin quản lý), nhóm sale, nhật ký đổi quyền,
-- hàm kiểm tra quyền dùng chung cho RLS và hàm nghiệp vụ dành cho admin.
-- Migration chỉ THÊM (idempotent), không sửa/xóa dữ liệu cũ.

-- ---------------------------------------------------------------------------
-- 1. Kiểu vai trò
-- ---------------------------------------------------------------------------
do $$
begin
  create type public.app_role as enum ('admin', 'director', 'sale_leader', 'sale', 'marketing');
exception
  when duplicate_object then null;
end
$$;

comment on type public.app_role is
  'Vai trò người dùng. Giai đoạn 2 thêm cskh, accountant bằng ALTER TYPE ... ADD VALUE.';

-- ---------------------------------------------------------------------------
-- 2. Hàm trigger dùng chung
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Chặn sửa/xóa trên bảng chỉ được thêm (nhật ký). Áp dụng cho mọi role, kể cả service_role.
create or replace function public.prevent_update_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Bảng % chỉ được thêm, không được sửa hoặc xóa', tg_table_name
    using errcode = '42501';
end;
$$;

revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.prevent_update_delete() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Bảng
-- ---------------------------------------------------------------------------

-- Hồ sơ nhân viên: 1-1 với auth.users. Không xóa tài khoản, chỉ khóa (is_active = false).
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  email text not null default '',
  full_name text not null default '' check (char_length(full_name) <= 120),
  is_active boolean not null default true,
  deactivated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict,
  constraint profiles_deactivated_consistent check ((is_active and deactivated_at is null) or not is_active)
);

-- Vai trò: mỗi người đúng 1 vai trò. Chỉ thay đổi qua hàm admin_* (không cấp quyền ghi trực tiếp).
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete restrict,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict,
  updated_by uuid references auth.users (id) on delete restrict
);

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict
);

create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete restrict,
  is_leader boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete restrict,
  unique (team_id, user_id)
);

create index if not exists team_members_user_id_idx on public.team_members (user_id);

-- Nhật ký đổi quyền / khóa tài khoản / xếp nhóm. Chỉ được thêm.
create table if not exists public.role_change_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete restrict,
  action text not null check (
    action in ('set_role', 'deactivate', 'reactivate', 'add_to_team', 'remove_from_team', 'create_team')
  ),
  old_value text,
  new_value text,
  reason text check (char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null references auth.users (id) on delete restrict
);

create index if not exists role_change_history_user_id_idx
  on public.role_change_history (user_id, created_at desc);

-- Nhóm mặc định giai đoạn đầu (đã chốt 29/12/2026): 1 nhóm chung gồm toàn bộ sale.
insert into public.teams (name) values ('Sale chung') on conflict (name) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Trigger
-- ---------------------------------------------------------------------------
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists user_roles_set_updated_at on public.user_roles;
create trigger user_roles_set_updated_at before update on public.user_roles
  for each row execute function public.set_updated_at();

drop trigger if exists teams_set_updated_at on public.teams;
create trigger teams_set_updated_at before update on public.teams
  for each row execute function public.set_updated_at();

drop trigger if exists team_members_set_updated_at on public.team_members;
create trigger team_members_set_updated_at before update on public.team_members
  for each row execute function public.set_updated_at();

drop trigger if exists role_change_history_append_only on public.role_change_history;
create trigger role_change_history_append_only before update or delete on public.role_change_history
  for each row execute function public.prevent_update_delete();

-- Tạo hồ sơ khi có tài khoản đăng nhập mới. KHÔNG gán vai trò: chưa có vai trò = không có quyền.
-- Chỉ lấy full_name từ metadata; vai trò không bao giờ đọc từ user_metadata.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    left(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 120)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 5. Hàm kiểm tra quyền (dùng trong RLS của mọi module)
-- Tài khoản bị khóa hoặc chưa có vai trò => current_app_role() trả NULL => không có quyền.
-- ---------------------------------------------------------------------------
create or replace function public.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select ur.role
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id
  where ur.user_id = (select auth.uid())
    and p.is_active;
$$;

create or replace function public.has_any_role(p_roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() = any (p_roles), false);
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() = 'admin', false);
$$;

-- Người gọi là leader (đang hoạt động) của một nhóm có chứa p_user_id.
create or replace function public.is_leader_of(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() = 'sale_leader', false)
    and exists (
      select 1
      from public.team_members l
      join public.team_members m on m.team_id = l.team_id
      where l.user_id = (select auth.uid())
        and l.is_leader
        and m.user_id = p_user_id
    );
$$;

-- p_user_id là leader của một nhóm mà người gọi (đang hoạt động) là thành viên.
create or replace function public.is_my_leader(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_app_role() is not null
    and exists (
      select 1
      from public.team_members me
      join public.team_members l on l.team_id = me.team_id
      where me.user_id = (select auth.uid())
        and l.user_id = p_user_id
        and l.is_leader
    );
$$;

create or replace function public.is_team_leader(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() = 'sale_leader', false)
    and exists (
      select 1 from public.team_members
      where team_id = p_team_id and user_id = (select auth.uid()) and is_leader
    );
$$;

create or replace function public.is_team_member(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_app_role() is not null
    and exists (
      select 1 from public.team_members
      where team_id = p_team_id and user_id = (select auth.uid())
    );
$$;

revoke execute on function public.current_app_role() from public, anon;
revoke execute on function public.has_any_role(public.app_role[]) from public, anon;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.is_leader_of(uuid) from public, anon;
revoke execute on function public.is_my_leader(uuid) from public, anon;
revoke execute on function public.is_team_leader(uuid) from public, anon;
revoke execute on function public.is_team_member(uuid) from public, anon;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.has_any_role(public.app_role[]) to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_leader_of(uuid) to authenticated;
grant execute on function public.is_my_leader(uuid) to authenticated;
grant execute on function public.is_team_leader(uuid) to authenticated;
grant execute on function public.is_team_member(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Quyền bảng + RLS
-- anon không có quyền gì. authenticated chỉ đọc (lọc bằng RLS) và tự sửa họ tên của mình.
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.role_change_history enable row level security;

revoke all on public.profiles, public.user_roles, public.teams, public.team_members,
  public.role_change_history from anon, authenticated;
grant select on public.profiles, public.user_roles, public.teams, public.team_members,
  public.role_change_history to authenticated;
grant update (full_name) on public.profiles to authenticated;

-- profiles: mình (kể cả khi bị khóa, để giao diện báo "tài khoản đã bị khóa"),
-- admin/director: tất cả; leader: thành viên nhóm; thành viên: leader của nhóm mình.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select public.has_any_role(array['admin', 'director']::public.app_role[]))
    or public.is_leader_of(id)
    or public.is_my_leader(id)
  );

-- Tự sửa họ tên của mình (cột khác bị chặn bằng column privilege). Tài khoản khóa không sửa được.
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and is_active)
  with check (id = (select auth.uid()) and is_active);

-- user_roles: vai trò của mình (kể cả khi bị khóa), admin/director: tất cả, leader: thành viên nhóm.
drop policy if exists user_roles_select on public.user_roles;
create policy user_roles_select on public.user_roles
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select public.has_any_role(array['admin', 'director']::public.app_role[]))
    or public.is_leader_of(user_id)
  );

drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams
  for select to authenticated
  using (
    (select public.has_any_role(array['admin', 'director']::public.app_role[]))
    or public.is_team_member(id)
  );

drop policy if exists team_members_select on public.team_members;
create policy team_members_select on public.team_members
  for select to authenticated
  using (
    (select public.has_any_role(array['admin', 'director']::public.app_role[]))
    or (user_id = (select auth.uid()) and (select public.current_app_role()) is not null)
    or public.is_team_leader(team_id)
  );

drop policy if exists role_change_history_select on public.role_change_history;
create policy role_change_history_select on public.role_change_history
  for select to authenticated
  using ((select public.has_any_role(array['admin', 'director']::public.app_role[])));

-- ---------------------------------------------------------------------------
-- 7. Hàm dành cho admin (SECURITY DEFINER, tự kiểm tra quyền, ghi nhật ký)
-- Khóa tư vấn (advisory lock) để các thao tác đổi quyền chạy tuần tự,
-- tránh 2 admin đồng thời hạ quyền nhau làm hệ thống mất admin.
-- ---------------------------------------------------------------------------
create or replace function public.assert_admin_caller()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
begin
  perform pg_advisory_xact_lock(hashtext('crm.admin_role_guard'));
  if v_caller is null or not public.is_admin() then
    raise exception 'Chỉ admin đang hoạt động mới được thực hiện thao tác này'
      using errcode = '42501';
  end if;
  return v_caller;
end;
$$;

revoke execute on function public.assert_admin_caller() from public, anon, authenticated;

create or replace function public.admin_set_user_role(
  p_user_id uuid,
  p_role public.app_role,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := public.assert_admin_caller();
  v_old public.app_role;
begin
  if p_user_id = v_caller then
    raise exception 'Không được tự đổi vai trò của chính mình';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Không tìm thấy người dùng';
  end if;

  select role into v_old from public.user_roles where user_id = p_user_id for update;

  if v_old is not distinct from p_role then
    return;
  end if;

  -- Luôn còn ít nhất 1 admin đang hoạt động.
  if v_old = 'admin' and not exists (
    select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id
    where ur.role = 'admin' and p.is_active and ur.user_id <> p_user_id
  ) then
    raise exception 'Không thể gỡ quyền admin cuối cùng';
  end if;

  insert into public.user_roles (user_id, role, created_by, updated_by)
  values (p_user_id, p_role, v_caller, v_caller)
  on conflict (user_id) do update set role = excluded.role, updated_by = excluded.updated_by;

  -- Không còn là leader thì bỏ cờ leader trong các nhóm.
  if p_role <> 'sale_leader' then
    update public.team_members set is_leader = false where user_id = p_user_id and is_leader;
  end if;

  insert into public.role_change_history (user_id, action, old_value, new_value, reason, created_by)
  values (p_user_id, 'set_role', v_old::text, p_role::text, p_reason, v_caller);
end;
$$;

create or replace function public.admin_set_user_active(
  p_user_id uuid,
  p_active boolean,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := public.assert_admin_caller();
  v_old boolean;
begin
  if p_user_id = v_caller then
    raise exception 'Không được tự khóa hoặc mở khóa tài khoản của chính mình';
  end if;

  select is_active into v_old from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'Không tìm thấy người dùng';
  end if;
  if v_old = p_active then
    return;
  end if;

  if not p_active and exists (
    select 1 from public.user_roles where user_id = p_user_id and role = 'admin'
  ) and not exists (
    select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id
    where ur.role = 'admin' and p.is_active and ur.user_id <> p_user_id
  ) then
    raise exception 'Không thể khóa admin cuối cùng';
  end if;

  update public.profiles
  set is_active = p_active,
      deactivated_at = case when p_active then null else now() end
  where id = p_user_id;

  insert into public.role_change_history (user_id, action, old_value, new_value, reason, created_by)
  values (
    p_user_id,
    case when p_active then 'reactivate' else 'deactivate' end,
    v_old::text, p_active::text, p_reason, v_caller
  );
end;
$$;

create or replace function public.admin_create_team(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := public.assert_admin_caller();
  v_id uuid;
begin
  insert into public.teams (name, created_by) values (btrim(p_name), v_caller) returning id into v_id;
  insert into public.role_change_history (user_id, action, new_value, created_by)
  values (v_caller, 'create_team', btrim(p_name), v_caller);
  return v_id;
end;
$$;

-- Thêm/cập nhật thành viên nhóm. Chỉ sale và sale_leader được vào nhóm; chỉ sale_leader được làm leader.
create or replace function public.admin_add_team_member(
  p_team_id uuid,
  p_user_id uuid,
  p_is_leader boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := public.assert_admin_caller();
  v_role public.app_role;
  v_team_name text;
begin
  select name into v_team_name from public.teams where id = p_team_id;
  if not found then
    raise exception 'Không tìm thấy nhóm';
  end if;

  select role into v_role from public.user_roles where user_id = p_user_id;
  if v_role is null or v_role not in ('sale', 'sale_leader') then
    raise exception 'Chỉ sale hoặc sale_leader mới được xếp vào nhóm';
  end if;
  if p_is_leader and v_role <> 'sale_leader' then
    raise exception 'Chỉ sale_leader mới được làm leader nhóm';
  end if;

  insert into public.team_members (team_id, user_id, is_leader, created_by)
  values (p_team_id, p_user_id, p_is_leader, v_caller)
  on conflict (team_id, user_id) do update set is_leader = excluded.is_leader;

  insert into public.role_change_history (user_id, action, new_value, created_by)
  values (p_user_id, 'add_to_team', v_team_name || case when p_is_leader then ' (leader)' else '' end, v_caller);
end;
$$;

create or replace function public.admin_remove_team_member(p_team_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := public.assert_admin_caller();
  v_team_name text;
begin
  select t.name into v_team_name
  from public.team_members tm join public.teams t on t.id = tm.team_id
  where tm.team_id = p_team_id and tm.user_id = p_user_id;
  if not found then
    raise exception 'Người dùng không thuộc nhóm này';
  end if;

  delete from public.team_members where team_id = p_team_id and user_id = p_user_id;

  insert into public.role_change_history (user_id, action, old_value, created_by)
  values (p_user_id, 'remove_from_team', v_team_name, v_caller);
end;
$$;

revoke execute on function public.admin_set_user_role(uuid, public.app_role, text) from public, anon;
revoke execute on function public.admin_set_user_active(uuid, boolean, text) from public, anon;
revoke execute on function public.admin_create_team(text) from public, anon;
revoke execute on function public.admin_add_team_member(uuid, uuid, boolean) from public, anon;
revoke execute on function public.admin_remove_team_member(uuid, uuid) from public, anon;
grant execute on function public.admin_set_user_role(uuid, public.app_role, text) to authenticated;
grant execute on function public.admin_set_user_active(uuid, boolean, text) to authenticated;
grant execute on function public.admin_create_team(text) to authenticated;
grant execute on function public.admin_add_team_member(uuid, uuid, boolean) to authenticated;
grant execute on function public.admin_remove_team_member(uuid, uuid) to authenticated;
