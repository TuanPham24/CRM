-- Bảo vệ chung: mọi bảng trong schema public phải bật RLS (CLAUDE.md, vùng 🔒 1).
-- Test này fail ngay khi có migration tạo bảng mà quên bật RLS.
begin;
create extension if not exists pgtap with schema extensions;

select plan(1);

select is_empty(
  $$
    select c.relname::text
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and not c.relrowsecurity
  $$,
  'Mọi bảng trong schema public đều bật RLS'
);

select * from finish();
rollback;
