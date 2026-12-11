-- ============================================================================
-- 科研实验计划管理系统 - Supabase 数据库结构与权限策略 (RLS)
-- 使用方法：
--   1. 在 Supabase 控制台打开 SQL Editor
--   2. 修改下方【第 1 步】中的两位管理员邮箱为您实际的邮箱地址
--   3. 全选并点击 Run 执行即可完成全部建表、权限与附件存储桶初始化
-- ============================================================================

-- 启用 UUID 扩展
create extension if not exists "pgcrypto";

-- ============================================================================
-- 第 1 步：预设两位管理员邮箱（请务必修改为实际的两位管理员邮箱！）
-- 提示：无论这两位管理员何时注册，系统都会自动赋予其管理员身份
-- ============================================================================
create table if not exists public.admin_whitelist (
  email text primary key,
  note text,
  created_at timestamptz not null default now()
);

-- 写入两位预设管理员邮箱
insert into public.admin_whitelist (email, note) values
  ('shanll206@163.com', '管理员 1'),
  ('xfeng1979@hotmail.com', '管理员 2')
on conflict (email) do nothing;

-- ============================================================================
-- 第 2 步：用户资料表 (profiles)
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  role text not null default 'member' check (role in ('admin', 'member')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 权限辅助函数（使用 SECURITY DEFINER 避免 RLS 递归查询）
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and is_active = true
  );
$$;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and is_active = true
  );
$$;

-- 自动更新 updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 新用户注册时自动写入 profiles，并自动识别两位预设管理员
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := 'member';
  v_name text;
begin
  if exists (
    select 1 from public.admin_whitelist
    where lower(email) = lower(new.email)
  ) then
    v_role := 'admin';
  end if;

  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(new.email, '@', 1)
  );

  insert into public.profiles (id, email, full_name, role, is_active)
  values (new.id, lower(new.email), v_name, v_role, true)
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(nullif(excluded.full_name, ''), public.profiles.full_name),
        role = case when v_role = 'admin' then 'admin' else public.profiles.role end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 第 3 步：实验计划表 (experiment_plans)
-- ============================================================================
create table if not exists public.experiment_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  lead_name text not null,
  project_name text not null default '',
  start_date date not null,
  end_date date not null,
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'completed')),
  progress_percent integer not null default 0 check (progress_percent >= 0 and progress_percent <= 100),
  description text not null default '',
  review_status text not null default 'pending' check (review_status in ('pending', 'approved', 'needs_revision')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_experiment_plans_user_id on public.experiment_plans(user_id);
create index if not exists idx_experiment_plans_status on public.experiment_plans(status);
create index if not exists idx_experiment_plans_review_status on public.experiment_plans(review_status);
create index if not exists idx_experiment_plans_dates on public.experiment_plans(start_date, end_date);

drop trigger if exists trg_experiment_plans_updated_at on public.experiment_plans;
create trigger trg_experiment_plans_updated_at
  before update on public.experiment_plans
  for each row execute function public.set_updated_at();

-- 保护审核字段：普通成员不能自行将 review_status 改为 approved（但修改后可从 needs_revision 重置为 pending）
create or replace function public.protect_review_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    if new.review_status is distinct from old.review_status then
      if not (old.review_status = 'needs_revision' and new.review_status = 'pending') then
        new.review_status := old.review_status;
      end if;
    end if;
    new.reviewed_by := old.reviewed_by;
    new.reviewed_at := old.reviewed_at;
    new.user_id := old.user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_review_fields on public.experiment_plans;
create trigger trg_protect_review_fields
  before update on public.experiment_plans
  for each row execute function public.protect_review_fields();

-- ============================================================================
-- 第 4 步：每周进展记录表 (progress_logs)
-- ============================================================================
create table if not exists public.progress_logs (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.experiment_plans(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  week_label text not null,
  log_date date not null default current_date,
  content text not null,
  next_step text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_progress_logs_plan_id on public.progress_logs(plan_id);

-- ============================================================================
-- 第 5 步：批注与点评表 (plan_comments)
-- ============================================================================
create table if not exists public.plan_comments (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.experiment_plans(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_plan_comments_plan_id on public.plan_comments(plan_id);

-- ============================================================================
-- 第 6 步：附件记录表 (plan_attachments)
-- ============================================================================
create table if not exists public.plan_attachments (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.experiment_plans(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  file_name text not null,
  file_path text not null,
  file_size bigint not null default 0,
  mime_type text not null default 'application/octet-stream',
  created_at timestamptz not null default now()
);

create index if not exists idx_plan_attachments_plan_id on public.plan_attachments(plan_id);

-- ============================================================================
-- 第 7 步：开启行级安全策略 (RLS) —— 核心权限隔离
-- 规则：普通成员只能查看/编辑自己的数据，两位管理员可查看所有人的数据
-- ============================================================================

alter table public.admin_whitelist enable row level security;
alter table public.profiles enable row level security;
alter table public.experiment_plans enable row level security;
alter table public.progress_logs enable row level security;
alter table public.plan_comments enable row level security;
alter table public.plan_attachments enable row level security;

-- admin_whitelist: 仅管理员可读
drop policy if exists "admin_whitelist_select_admin" on public.admin_whitelist;
create policy "admin_whitelist_select_admin" on public.admin_whitelist
  for select using (public.is_admin());

-- profiles: 本人可读自己，管理员可读所有人；本人可改姓名，管理员可改状态
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles
  for update using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select p.role from public.profiles p where p.id = auth.uid())
    and is_active = (select p.is_active from public.profiles p where p.id = auth.uid())
  );

drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin" on public.profiles
  for update using (public.is_admin());

-- experiment_plans: 仅本人或管理员可见
drop policy if exists "plans_select" on public.experiment_plans;
create policy "plans_select" on public.experiment_plans
  for select using (
    (user_id = auth.uid() and public.is_active_user())
    or public.is_admin()
  );

drop policy if exists "plans_insert" on public.experiment_plans;
create policy "plans_insert" on public.experiment_plans
  for insert with check (
    user_id = auth.uid()
    and public.is_active_user()
  );

drop policy if exists "plans_update" on public.experiment_plans;
create policy "plans_update" on public.experiment_plans
  for update using (
    (user_id = auth.uid() and public.is_active_user())
    or public.is_admin()
  );

drop policy if exists "plans_delete" on public.experiment_plans;
create policy "plans_delete" on public.experiment_plans
  for delete using (
    (user_id = auth.uid() and public.is_active_user())
    or public.is_admin()
  );

-- progress_logs: 仅所属计划的本人或管理员可见
drop policy if exists "logs_select" on public.progress_logs;
create policy "logs_select" on public.progress_logs
  for select using (
    (user_id = auth.uid() and public.is_active_user())
    or public.is_admin()
  );

drop policy if exists "logs_insert" on public.progress_logs;
create policy "logs_insert" on public.progress_logs
  for insert with check (
    user_id = auth.uid()
    and public.is_active_user()
    and exists (
      select 1 from public.experiment_plans ep
      where ep.id = plan_id and ep.user_id = auth.uid()
    )
  );

drop policy if exists "logs_delete" on public.progress_logs;
create policy "logs_delete" on public.progress_logs
  for delete using (
    (user_id = auth.uid() and public.is_active_user())
    or public.is_admin()
  );

-- plan_comments: 本人可看自己计划的批注并回复；管理员可看并批注所有计划
drop policy if exists "comments_select" on public.plan_comments;
create policy "comments_select" on public.plan_comments
  for select using (
    public.is_admin()
    or (
      public.is_active_user()
      and exists (
        select 1 from public.experiment_plans ep
        where ep.id = plan_id and ep.user_id = auth.uid()
      )
    )
  );

drop policy if exists "comments_insert" on public.plan_comments;
create policy "comments_insert" on public.plan_comments
  for insert with check (
    author_id = auth.uid()
    and public.is_active_user()
    and (
      public.is_admin()
      or exists (
        select 1 from public.experiment_plans ep
        where ep.id = plan_id and ep.user_id = auth.uid()
      )
    )
  );

drop policy if exists "comments_delete" on public.plan_comments;
create policy "comments_delete" on public.plan_comments
  for delete using (author_id = auth.uid() or public.is_admin());

-- plan_attachments: 仅所属计划的本人或管理员可见
drop policy if exists "attachments_select" on public.plan_attachments;
create policy "attachments_select" on public.plan_attachments
  for select using (
    (user_id = auth.uid() and public.is_active_user())
    or public.is_admin()
  );

drop policy if exists "attachments_insert" on public.plan_attachments;
create policy "attachments_insert" on public.plan_attachments
  for insert with check (
    user_id = auth.uid()
    and public.is_active_user()
    and exists (
      select 1 from public.experiment_plans ep
      where ep.id = plan_id and ep.user_id = auth.uid()
    )
  );

drop policy if exists "attachments_delete" on public.plan_attachments;
create policy "attachments_delete" on public.plan_attachments
  for delete using (
    (user_id = auth.uid() and public.is_active_user())
    or public.is_admin()
  );

-- ============================================================================
-- 第 8 步：附件存储桶 (experiment-files) 及存储权限隔离
-- 文件路径规范：{user_id}/{plan_id}/{timestamp}_{filename}
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('experiment-files', 'experiment-files', false, 20971520) -- 单文件最大 20MB
on conflict (id) do nothing;

drop policy if exists "storage_experiment_files_select" on storage.objects;
create policy "storage_experiment_files_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'experiment-files'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "storage_experiment_files_insert" on storage.objects;
create policy "storage_experiment_files_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'experiment-files'
    and public.is_active_user()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "storage_experiment_files_delete" on storage.objects;
create policy "storage_experiment_files_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'experiment-files'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

-- ============================================================================
-- 第 9 步：授予 authenticated 角色表访问权限（受 RLS 严格约束）并补齐已注册用户资料
-- ============================================================================
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.experiment_plans to authenticated;
grant select, insert, update, delete on public.progress_logs to authenticated;
grant select, insert, update, delete on public.plan_comments to authenticated;
grant select, insert, update, delete on public.plan_attachments to authenticated;
grant select on public.admin_whitelist to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_active_user() to authenticated;

insert into public.profiles (id, email, full_name, role, is_active)
select
  u.id,
  lower(u.email),
  coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(u.email, '@', 1)),
  case when exists (select 1 from public.admin_whitelist aw where lower(aw.email) = lower(u.email))
       then 'admin' else 'member' end,
  true
from auth.users u
on conflict (id) do update
  set role = case when exists (select 1 from public.admin_whitelist aw where lower(aw.email) = lower(excluded.email))
                  then 'admin' else public.profiles.role end;
