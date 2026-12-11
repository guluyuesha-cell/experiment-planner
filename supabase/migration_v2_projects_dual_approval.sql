-- ============================================================================
-- 升级脚本 V2：区分不同项目 + 双管理员共同同意审批机制
-- 使用方法：在 Supabase SQL Editor 粘贴全选并点击 Run（可重复安全执行，不丢失已有数据）
-- ============================================================================

-- 1. 创建项目表 (projects)
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  code text not null default '',
  description text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.projects enable row level security;

drop policy if exists "projects_select_all_active" on public.projects;
create policy "projects_select_all_active" on public.projects
  for select using (public.is_active_user() or public.is_admin());

drop policy if exists "projects_insert_admin" on public.projects;
create policy "projects_insert_admin" on public.projects
  for insert with check (public.is_admin());

drop policy if exists "projects_update_admin" on public.projects;
create policy "projects_update_admin" on public.projects
  for update using (public.is_admin());

drop policy if exists "projects_delete_admin" on public.projects;
create policy "projects_delete_admin" on public.projects
  for delete using (public.is_admin());

-- 给 experiment_plans 增加 project_id 外键（兼容已有 project_name 字段）
alter table public.experiment_plans
  add column if not exists project_id uuid references public.projects(id) on delete set null;

create index if not exists idx_experiment_plans_project_id on public.experiment_plans(project_id);

-- 2. 扩展 experiment_plans.review_status 支持 partial_approved（1/2 管理员已同意）
alter table public.experiment_plans
  drop constraint if exists experiment_plans_review_status_check;

alter table public.experiment_plans
  add constraint experiment_plans_review_status_check
  check (review_status in ('pending', 'partial_approved', 'approved', 'needs_revision'));

-- 3. 创建双管理员审批记录表 (plan_approvals)
-- 每位管理员对每条实验计划只能投出自己的 1 票（approved / needs_revision），防止代签
create table if not exists public.plan_approvals (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.experiment_plans(id) on delete cascade,
  admin_id uuid not null references public.profiles(id) on delete cascade,
  decision text not null check (decision in ('approved', 'needs_revision')),
  updated_at timestamptz not null default now(),
  unique (plan_id, admin_id)
);

create index if not exists idx_plan_approvals_plan_id on public.plan_approvals(plan_id);

alter table public.plan_approvals enable row level security;

-- 计划提交人可查看自己计划的审批进度；管理员可查看全部
drop policy if exists "approvals_select" on public.plan_approvals;
create policy "approvals_select" on public.plan_approvals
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

-- 仅管理员可写入/修改/撤回「自己」的审批记录
drop policy if exists "approvals_insert_self_admin" on public.plan_approvals;
create policy "approvals_insert_self_admin" on public.plan_approvals
  for insert with check (public.is_admin() and admin_id = auth.uid());

drop policy if exists "approvals_update_self_admin" on public.plan_approvals;
create policy "approvals_update_self_admin" on public.plan_approvals
  for update using (public.is_admin() and admin_id = auth.uid())
  with check (public.is_admin() and admin_id = auth.uid());

drop policy if exists "approvals_delete_self_admin" on public.plan_approvals;
create policy "approvals_delete_self_admin" on public.plan_approvals
  for delete using (public.is_admin() and admin_id = auth.uid());

-- 4. 自动汇总双管理员审批状态的触发器
-- 规则：
--   - 任意一位管理员标记 needs_revision -> 整体状态为 needs_revision
--   - 至少 2 位不同管理员标记 approved（且无 needs_revision）-> 整体状态为 approved
--   - 恰好 1 位管理员标记 approved（且无 needs_revision）-> 整体状态为 partial_approved
--   - 0 条记录 -> 整体状态为 pending
create or replace function public.sync_plan_review_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan_id uuid;
  v_approved_count integer;
  v_revision_count integer;
  v_new_status text;
  v_last_admin uuid;
begin
  v_plan_id := coalesce(new.plan_id, old.plan_id);

  select
    count(*) filter (where decision = 'approved'),
    count(*) filter (where decision = 'needs_revision')
  into v_approved_count, v_revision_count
  from public.plan_approvals
  where plan_id = v_plan_id;

  if v_revision_count > 0 then
    v_new_status := 'needs_revision';
  elsif v_approved_count >= 2 then
    v_new_status := 'approved';
  elsif v_approved_count = 1 then
    v_new_status := 'partial_approved';
  else
    v_new_status := 'pending';
  end if;

  select admin_id into v_last_admin
  from public.plan_approvals
  where plan_id = v_plan_id
  order by updated_at desc
  limit 1;

  update public.experiment_plans
  set
    review_status = v_new_status,
    reviewed_by = v_last_admin,
    reviewed_at = case when v_last_admin is null then null else now() end
  where id = v_plan_id;

  return null;
end;
$$;

drop trigger if exists trg_sync_plan_review_status on public.plan_approvals;
create trigger trg_sync_plan_review_status
  after insert or update or delete on public.plan_approvals
  for each row execute function public.sync_plan_review_status();

-- 5. 普通成员修改「需修改」计划并重新提交时，自动清空旧的审批投票以便两位管理员重新确认
create or replace function public.reset_approvals_on_resubmit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.review_status = 'needs_revision' and new.review_status = 'pending' then
    delete from public.plan_approvals where plan_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_reset_approvals_on_resubmit on public.experiment_plans;
create trigger trg_reset_approvals_on_resubmit
  after update of review_status on public.experiment_plans
  for each row execute function public.reset_approvals_on_resubmit();

-- 6. 允许所有已登录成员看到两位管理员的姓名/邮箱（仅用于展示双管理员审批进度，不暴露其他普通成员）
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select using (
    id = auth.uid()
    or role = 'admin'
    or public.is_admin()
  );

-- 7. 授予 authenticated 角色对新表的权限（受 RLS 约束）
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, update, delete on public.plan_approvals to authenticated;

-- 8. 将现有计划中已填写过的非空 project_name 自动同步为初始项目（可选）
insert into public.projects (name)
select distinct trim(project_name)
from public.experiment_plans
where trim(coalesce(project_name, '')) <> ''
on conflict (name) do nothing;
