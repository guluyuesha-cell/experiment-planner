// Supabase 云端数据层（生产环境：Vercel + Supabase）
// 所有数据隔离均由 PostgreSQL RLS 与 Storage RLS 强制执行

export class SupabaseStore {
  constructor(supabaseUrl, supabaseAnonKey, adminActionsEnabled = false) {
    this.mode = 'supabase';
    this.adminActionsEnabled = adminActionsEnabled;
    this.client = window.supabase.createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true
      }
    });
  }

  async getSessionUser() {
    const { data: { session }, error } = await this.client.auth.getSession();
    if (error || !session?.user) return null;

    const { data: profile, error: pErr } = await this.client
      .from('profiles')
      .select('*')
      .eq('id', session.user.id)
      .single();

    if (pErr || !profile) return null;
    if (!profile.is_active) {
      await this.client.auth.signOut();
      throw new Error('您的账号已被管理员禁用，请联系实验室管理员。');
    }
    return profile;
  }

  async signIn(email, password) {
    const { data, error } = await this.client.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password
    });
    if (error) throw new Error(translateAuthError(error.message));

    const user = await this.getSessionUser();
    if (!user) throw new Error('未找到用户资料，请联系管理员检查数据库触发器。');
    return user;
  }

  async signUp(email, password, fullName) {
    const { data, error } = await this.client.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        data: { full_name: fullName.trim() }
      }
    });
    if (error) throw new Error(translateAuthError(error.message));

    if (!data.session) {
      return {
        needsEmailConfirm: true,
        message: '注册成功！请先前往邮箱点击确认链接，然后再登录系统。'
      };
    }

    const user = await this.getSessionUser();
    return { needsEmailConfirm: false, user };
  }

  async signOut() {
    await this.client.auth.signOut();
  }

  async listPlans() {
    const { data, error } = await this.client
      .from('experiment_plans')
      .select(`
        *,
        owner:profiles!experiment_plans_user_id_fkey(id, full_name, email, role),
        reviewer:profiles!experiment_plans_reviewed_by_fkey(id, full_name, email),
        approvals:plan_approvals(id, admin_id, decision, updated_at, admin:profiles!plan_approvals_admin_id_fkey(id, full_name, email)),
        shares:plan_shares(id, shared_with, shared_by, created_at, member:profiles!plan_shares_shared_with_fkey(id, full_name, email)),
        comments:plan_comments(id, content, created_at, author:profiles!plan_comments_author_id_fkey(id, full_name, email, role))
      `)
      .order('updated_at', { ascending: false });

    if (error) {
      // 如果尚未执行 V3 升级脚本导致 plan_shares 表不存在，自动降级查询避免整页报错
      if (String(error.message || '').includes('plan_shares')) {
        const fallback = await this.client
          .from('experiment_plans')
          .select(`
            *,
            owner:profiles!experiment_plans_user_id_fkey(id, full_name, email, role),
            reviewer:profiles!experiment_plans_reviewed_by_fkey(id, full_name, email),
            approvals:plan_approvals(id, admin_id, decision, updated_at, admin:profiles!plan_approvals_admin_id_fkey(id, full_name, email)),
            comments:plan_comments(id, content, created_at, author:profiles!plan_comments_author_id_fkey(id, full_name, email, role))
          `)
          .order('updated_at', { ascending: false });
        if (fallback.error) throw new Error('加载实验计划失败：' + fallback.error.message);
        return (fallback.data || []).map((p) => ({ ...p, shares: [] }));
      }
      throw new Error('加载实验计划失败：' + error.message);
    }
    return data || [];
  }

  async sharePlan(planId, targetUserId) {
    const { data: { user } } = await this.client.auth.getUser();
    if (!user) throw new Error('请先登录');
    const { error } = await this.client
      .from('plan_shares')
      .upsert(
        { plan_id: planId, shared_with: targetUserId, shared_by: user.id },
        { onConflict: 'plan_id,shared_with' }
      );
    if (error) throw new Error('分享计划失败（请确认已执行 V3 数据库升级脚本）：' + error.message);
  }

  async unsharePlan(planId, targetUserId) {
    const { error } = await this.client
      .from('plan_shares')
      .delete()
      .eq('plan_id', planId)
      .eq('shared_with', targetUserId);
    if (error) throw new Error('取消分享失败：' + error.message);
  }

  async listProjects() {
    const { data, error } = await this.client
      .from('projects')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) return [];
    return data || [];
  }

  async createProject(payload) {
    const { data: { user } } = await this.client.auth.getUser();
    if (!user) throw new Error('请先登录');
    const { data, error } = await this.client
      .from('projects')
      .insert({
        name: payload.name.trim(),
        code: (payload.code || '').trim(),
        description: (payload.description || '').trim(),
        created_by: user.id
      })
      .select()
      .single();
    if (error) {
      if (error.code === '23505') throw new Error('该项目名称已存在');
      throw new Error('创建项目失败：' + error.message);
    }
    return data;
  }

  async deleteProject(projectId) {
    const { error } = await this.client
      .from('projects')
      .delete()
      .eq('id', projectId);
    if (error) throw new Error('删除项目失败：' + error.message);
  }

  async listAdmins() {
    const { data, error } = await this.client
      .from('profiles')
      .select('id, full_name, email, role')
      .eq('role', 'admin')
      .order('created_at', { ascending: true });
    if (error) return [];
    return data || [];
  }

  async createPlan(payload) {
    const { data: { user } } = await this.client.auth.getUser();
    if (!user) throw new Error('请先登录');

    const { data, error } = await this.client
      .from('experiment_plans')
      .insert({
        user_id: user.id,
        title: payload.title,
        lead_name: payload.lead_name,
        project_id: payload.project_id || null,
        project_name: payload.project_name || '',
        start_date: payload.start_date,
        end_date: payload.end_date,
        status: payload.status || 'not_started',
        progress_percent: Number(payload.progress_percent || 0),
        description: payload.description || ''
      })
      .select()
      .single();

    if (error) throw new Error('创建实验计划失败：' + error.message);
    return data;
  }

  async updatePlan(planId, payload) {
    const updateData = {
      title: payload.title,
      lead_name: payload.lead_name,
      project_id: payload.project_id || null,
      project_name: payload.project_name || '',
      start_date: payload.start_date,
      end_date: payload.end_date,
      status: payload.status,
      progress_percent: Number(payload.progress_percent || 0),
      description: payload.description || ''
    };
    if (payload.resetReviewToPending) {
      updateData.review_status = 'pending';
    }

    const { data, error } = await this.client
      .from('experiment_plans')
      .update(updateData)
      .eq('id', planId)
      .select()
      .single();

    if (error) throw new Error('更新实验计划失败：' + error.message);
    return data;
  }

  async deletePlan(planId) {
    // 先清理附件存储文件
    const { data: attachments } = await this.client
      .from('plan_attachments')
      .select('file_path')
      .eq('plan_id', planId);

    if (attachments && attachments.length > 0) {
      await this.client.storage
        .from('experiment-files')
        .remove(attachments.map((a) => a.file_path));
    }

    const { error } = await this.client
      .from('experiment_plans')
      .delete()
      .eq('id', planId);

    if (error) throw new Error('删除实验计划失败：' + error.message);
  }

  async castApproval(planId, decision) {
    const { data: { user } } = await this.client.auth.getUser();
    if (!user) throw new Error('请先登录');

    if (decision === 'withdraw') {
      const { error } = await this.client
        .from('plan_approvals')
        .delete()
        .eq('plan_id', planId)
        .eq('admin_id', user.id);
      if (error) throw new Error('撤回审批决定失败：' + error.message);
      return;
    }

    const { error } = await this.client
      .from('plan_approvals')
      .upsert(
        {
          plan_id: planId,
          admin_id: user.id,
          decision,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'plan_id,admin_id' }
      );

    if (error) throw new Error('提交审批决定失败：' + error.message);
  }

  async getPlanDetails(planId) {
    const [logsRes, commentsRes, attachmentsRes] = await Promise.all([
      this.client
        .from('progress_logs')
        .select('*')
        .eq('plan_id', planId)
        .order('log_date', { ascending: false })
        .order('created_at', { ascending: false }),
      this.client
        .from('plan_comments')
        .select('*, author:profiles!plan_comments_author_id_fkey(id, full_name, email, role)')
        .eq('plan_id', planId)
        .order('created_at', { ascending: true }),
      this.client
        .from('plan_attachments')
        .select('*')
        .eq('plan_id', planId)
        .order('created_at', { ascending: false })
    ]);

    if (logsRes.error) throw new Error('加载进展记录失败：' + logsRes.error.message);
    if (commentsRes.error) throw new Error('加载批注失败：' + commentsRes.error.message);
    if (attachmentsRes.error) throw new Error('加载附件失败：' + attachmentsRes.error.message);

    return {
      logs: logsRes.data || [],
      comments: commentsRes.data || [],
      attachments: attachmentsRes.data || []
    };
  }

  async addProgressLog(planId, payload) {
    const { data: { user } } = await this.client.auth.getUser();
    if (!user) throw new Error('请先登录');

    const { data, error } = await this.client
      .from('progress_logs')
      .insert({
        plan_id: planId,
        user_id: user.id,
        week_label: payload.week_label,
        log_date: payload.log_date,
        content: payload.content,
        next_step: payload.next_step || ''
      })
      .select()
      .single();

    if (error) throw new Error('添加每周进展失败：' + error.message);
    return data;
  }

  async deleteProgressLog(logId) {
    const { error } = await this.client
      .from('progress_logs')
      .delete()
      .eq('id', logId);
    if (error) throw new Error('删除进展记录失败：' + error.message);
  }

  async addComment(planId, content) {
    const { data: { user } } = await this.client.auth.getUser();
    if (!user) throw new Error('请先登录');

    const { data, error } = await this.client
      .from('plan_comments')
      .insert({
        plan_id: planId,
        author_id: user.id,
        content
      })
      .select('*, author:profiles!plan_comments_author_id_fkey(id, full_name, email, role)')
      .single();

    if (error) throw new Error('发布批注失败：' + error.message);
    return data;
  }

  async deleteComment(commentId) {
    const { error } = await this.client
      .from('plan_comments')
      .delete()
      .eq('id', commentId);
    if (error) throw new Error('删除批注失败：' + error.message);
  }

  async uploadAttachment(planId, file) {
    const { data: { user } } = await this.client.auth.getUser();
    if (!user) throw new Error('请先登录');

    if (file.size > 20 * 1024 * 1024) {
      throw new Error('单个文件不能超过 20MB');
    }

    const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')) : '';
    const safeName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
    const filePath = `${user.id}/${planId}/${safeName}`;

    const { error: uploadErr } = await this.client.storage
      .from('experiment-files')
      .upload(filePath, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: false
      });

    if (uploadErr) throw new Error('文件上传失败：' + uploadErr.message);

    const { data, error: dbErr } = await this.client
      .from('plan_attachments')
      .insert({
        plan_id: planId,
        user_id: user.id,
        file_name: file.name,
        file_path: filePath,
        file_size: file.size,
        mime_type: file.type || 'application/octet-stream'
      })
      .select()
      .single();

    if (dbErr) {
      await this.client.storage.from('experiment-files').remove([filePath]);
      throw new Error('保存附件记录失败：' + dbErr.message);
    }
    return data;
  }

  async getAttachmentDownloadUrl(attachment) {
    const { data, error } = await this.client.storage
      .from('experiment-files')
      .createSignedUrl(attachment.file_path, 300, {
        download: attachment.file_name
      });

    if (error || !data?.signedUrl) {
      throw new Error('获取下载链接失败：' + (error?.message || '未知错误'));
    }
    return data.signedUrl;
  }

  async deleteAttachment(attachment) {
    await this.client.storage.from('experiment-files').remove([attachment.file_path]);
    const { error } = await this.client
      .from('plan_attachments')
      .delete()
      .eq('id', attachment.id);
    if (error) throw new Error('删除附件失败：' + error.message);
  }

  async listMembers() {
    const { data, error } = await this.client
      .from('profiles')
      .select('*')
      .order('role', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) throw new Error('加载成员列表失败：' + error.message);
    return data || [];
  }

  async adminResetPassword(targetUserId, newPassword, targetEmail) {
    if (this.adminActionsEnabled) {
      const { data: { session } } = await this.client.auth.getSession();
      if (!session?.access_token) throw new Error('请重新登录');

      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          action: 'reset_password',
          targetUserId,
          newPassword
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '重置密码失败');
      return json;
    }

    // 静态托管模式（如 GitHub Pages）：直接通过 Supabase 发送重置密码邮件
    if (!targetEmail) throw new Error('缺少成员邮箱，无法发送重置邮件');
    const { error } = await this.client.auth.resetPasswordForEmail(targetEmail, {
      redirectTo: window.location.origin + window.location.pathname
    });
    if (error) throw new Error('发送密码重置邮件失败：' + error.message);
    return { ok: true, message: `已向 ${targetEmail} 发送密码重置邮件` };
  }

  async adminToggleUserActive(targetUserId, isActive) {
    if (this.adminActionsEnabled) {
      const { data: { session } } = await this.client.auth.getSession();
      if (!session?.access_token) throw new Error('请重新登录');

      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          action: 'toggle_active',
          targetUserId,
          isActive
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || '更新账号状态失败');
      return json;
    }

    // 静态托管模式（如 GitHub Pages）：通过管理员 RLS 策略直接更新 profiles.is_active
    // 被禁用账号在数据库 RLS 层与登录检查层均会被立即拦截
    const { error } = await this.client
      .from('profiles')
      .update({ is_active: Boolean(isActive) })
      .eq('id', targetUserId);
    if (error) throw new Error('更新账号状态失败：' + error.message);
    return {
      ok: true,
      is_active: Boolean(isActive),
      message: isActive ? '已恢复该账号权限' : '已禁用该账号'
    };
  }
}

function translateAuthError(msg = '') {
  const lower = msg.toLowerCase();
  if (lower.includes('invalid login credentials')) return '邮箱或密码错误，请检查后重试。';
  if (lower.includes('email not confirmed')) return '该邮箱尚未验证，请前往邮箱点击确认链接。';
  if (lower.includes('user already registered')) return '该邮箱已注册，请直接登录。';
  if (lower.includes('password should be at least')) return '密码长度至少为 6 位。';
  if (lower.includes('user is banned')) return '您的账号已被管理员禁用，请联系实验室管理员。';
  return msg;
}
