-- ============================================================================
-- 升级脚本 V3：管理员向指定成员分享/开放单条实验计划（含附件与进展只读共享）
-- 使用方法：在 Supabase SQL Editor 粘贴全选并点击 Run（可重复安全执行，不丢失已有数据）
-- ============================================================================

-- 1. 创建计划分享表 (plan_shares)
create table if not exists public.plan_shares (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.experiment_plans(id) on delete cascade,
  shared_with uuid not null references public.profiles(id) on delete cascade,
  shared_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (plan_id, shared_with)
);

create index if not exists idx_plan_shares_plan_id on public.plan_shares(plan_id);
create index if not exists idx_plan_shares_shared_with on public.plan_shares(shared_with);

alter table public.plan_shares enable row level security;

-- 2. 辅助函数（SECURITY DEFINER 避免跨表 RLS 递归）
create or replace function public.is_plan_shared_with_me(p_plan_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.plan_shares
    where plan_id = p_plan_id
      and shared_with = auth.uid()
  );
$$;

create or replace function public.can_view_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    p_profile_id = auth.uid()
    or public.is_admin()
    or exists (select 1 from public.profiles where id = p_profile_id and role = 'admin')
    or exists (
      select 1
      from public.experiment_plans ep
      join public.plan_shares ps on ps.plan_id = ep.id
      where ep.user_id = p_profile_id
        and ps.shared_with = auth.uid()
    );
$$;

create or replace function public.can_read_shared_attachment(p_file_path text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.plan_attachments pa
    join public.plan_shares ps on ps.plan_id = pa.plan_id
    where pa.file_path = p_file_path
      and ps.shared_with = auth.uid()
  );
$$;

-- 3. plan_shares 权限：仅管理员可增删分享；管理员或被分享者可查看
drop policy if exists "plan_shares_select" on public.plan_shares;
create policy "plan_shares_select" on public.plan_shares
  for select using (
    public.is_admin()
    or (shared_with = auth.uid() and public.is_active_user())
  );

drop policy if exists "plan_shares_insert_admin" on public.plan_shares;
create policy "plan_shares_insert_admin" on public.plan_shares
  for insert with check (public.is_admin());

drop policy if exists "plan_shares_update_admin" on public.plan_shares;
create policy "plan_shares_update_admin" on public.plan_shares
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "plan_shares_delete_admin" on public.plan_shares;
create policy "plan_shares_delete_admin" on public.plan_shares
  for delete using (public.is_admin());

-- 4. 更新相关表的 SELECT 策略：允许被分享成员查看该条计划、进展、附件、审批进度与批注
-- 注意：普通成员对被分享的计划仅可查看与批注，不可修改或删除原计划
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select using (public.can_view_profile(id));

drop policy if exists "plans_select" on public.experiment_plans;
create policy "plans_select" on public.experiment_plans
  for select using (
    public.is_admin()
    or (
      public.is_active_user()
      and (user_id = auth.uid() or public.is_plan_shared_with_me(id))
    )
  );

drop policy if exists "logs_select" on public.progress_logs;
create policy "logs_select" on public.progress_logs
  for select using (
    public.is_admin()
    or (
      public.is_active_user()
      and (user_id = auth.uid() or public.is_plan_shared_with_me(plan_id))
    )
  );

drop policy if exists "attachments_select" on public.plan_attachments;
create policy "attachments_select" on public.plan_attachments
  for select using (
    public.is_admin()
    or (
      public.is_active_user()
      and (user_id = auth.uid() or public.is_plan_shared_with_me(plan_id))
    )
  );

drop policy if exists "approvals_select" on public.plan_approvals;
create policy "approvals_select" on public.plan_approvals
  for select using (
    public.is_admin()
    or (
      public.is_active_user()
      and (
        public.is_plan_shared_with_me(plan_id)
        or exists (
          select 1 from public.experiment_plans ep
          where ep.id = plan_id and ep.user_id = auth.uid()
        )
      )
    )
  );

drop policy if exists "comments_select" on public.plan_comments;
create policy "comments_select" on public.plan_comments
  for select using (
    public.is_admin()
    or (
      public.is_active_user()
      and (
        public.is_plan_shared_with_me(plan_id)
        or exists (
          select 1 from public.experiment_plans ep
          where ep.id = plan_id and ep.user_id = auth.uid()
        )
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
      or public.is_plan_shared_with_me(plan_id)
      or exists (
        select 1 from public.experiment_plans ep
        where ep.id = plan_id and ep.user_id = auth.uid()
      )
    )
  );

-- 允许被分享成员下载该计划的附件文件
drop policy if exists "storage_experiment_files_select" on storage.objects;
create policy "storage_experiment_files_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'experiment-files'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
      or public.can_read_shared_attachment(name)
    )
  );

-- 5. 授予 authenticated 角色权限
grant select, insert, update, delete on public.plan_shares to authenticated;
grant execute on function public.is_plan_shared_with_me(uuid) to authenticated;
grant execute on function public.can_view_profile(uuid) to authenticated;
grant execute on function public.can_read_shared_attachment(text) to authenticated;
