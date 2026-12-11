-- ============================================================================
-- 升级脚本 V4：项目名称权限隔离（普通成员仅可见与自己/被分享计划相关的项目名称）
-- 使用方法：在 Supabase SQL Editor 粘贴并点击 Run
-- ============================================================================

create or replace function public.can_view_project(p_project_id uuid, p_project_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_admin()
    or (
      public.is_active_user()
      and exists (
        select 1
        from public.experiment_plans ep
        where (ep.user_id = auth.uid() or public.is_plan_shared_with_me(ep.id))
          and (
            ep.project_id = p_project_id
            or lower(trim(coalesce(ep.project_name, ''))) = lower(trim(coalesce(p_project_name, '')))
          )
      )
    );
$$;

drop policy if exists "projects_select_all_active" on public.projects;
create policy "projects_select_all_active" on public.projects
  for select using (public.can_view_project(id, name));

grant execute on function public.can_view_project(uuid, text) to authenticated;
