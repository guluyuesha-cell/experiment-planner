// 本地演示数据层（无需配置数据库即可在浏览器完整体验所有功能）
// 严格模拟与 Supabase RLS 一致的权限隔离：普通成员只能看到自己填写的实验计划，两位管理员可以看到所有人的计划

const STORAGE_KEY = 'lab_experiment_planner_demo_v1';

function uid() {
  return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

function createSeedData() {
  const now = new Date().toISOString();
  const users = [
    {
      id: 'u_admin_1',
      email: 'admin1@lab.edu.cn',
      password: 'password123',
      full_name: '单老师（管理员1）',
      role: 'admin',
      is_active: true,
      created_at: '2026-11-01T08:00:00Z'
    },
    {
      id: 'u_admin_2',
      email: 'admin2@lab.edu.cn',
      password: 'password123',
      full_name: '李老师（管理员2）',
      role: 'admin',
      is_active: true,
      created_at: '2026-11-01T08:05:00Z'
    },
    {
      id: 'u_member_1',
      email: 'zhangsan@lab.edu.cn',
      password: 'password123',
      full_name: '张三',
      role: 'member',
      is_active: true,
      created_at: '2026-11-05T09:00:00Z'
    },
    {
      id: 'u_member_2',
      email: 'lisi@lab.edu.cn',
      password: 'password123',
      full_name: '李四',
      role: 'member',
      is_active: true,
      created_at: '2026-11-06T10:30:00Z'
    }
  ];

  const plans = [
    {
      id: 'p_1',
      user_id: 'u_member_1',
      title: 'CLL1 靶点慢病毒感染及流式分选效率验证',
      lead_name: '张三',
      project_name: '国青基金 - CLL1 筛选课题',
      start_date: '2026-12-01',
      end_date: '2026-12-25',
      status: 'in_progress',
      progress_percent: 65,
      description: '完成 3 个不同 MOI 梯度下的感染测试，检测 GFP 阳性率与细胞活性，确定最佳转导条件。',
      review_status: 'approved',
      reviewed_by: 'u_admin_1',
      reviewed_at: '2026-12-03T10:00:00Z',
      created_at: '2026-12-01T08:30:00Z',
      updated_at: now
    },
    {
      id: 'p_2',
      user_id: 'u_member_1',
      title: '下游转录组 RNA-seq 样本制备与质检',
      lead_name: '张三',
      project_name: '国青基金 - CLL1 筛选课题',
      start_date: '2026-12-20',
      end_date: '2027-01-10',
      status: 'not_started',
      progress_percent: 10,
      description: '每组 3 个生物学重复，提取总 RNA 后送测序公司进行 RIN 值质检。',
      review_status: 'partial_approved',
      reviewed_by: 'u_admin_1',
      reviewed_at: '2026-12-09T09:00:00Z',
      created_at: '2026-12-08T14:20:00Z',
      updated_at: now
    },
    {
      id: 'p_3',
      user_id: 'u_member_2',
      title: '肝性脑病小鼠模型血氨测定及行为学评分',
      lead_name: '李四',
      project_name: '肝功能不全机制研究',
      start_date: '2026-11-20',
      end_date: '2026-12-18',
      status: 'in_progress',
      progress_percent: 80,
      description: '对比对照组与模型组小鼠的旷场实验数据与血氨浓度，补充脑组织切片染色。',
      review_status: 'needs_revision',
      reviewed_by: 'u_admin_2',
      reviewed_at: '2026-12-09T16:15:00Z',
      created_at: '2026-11-20T09:00:00Z',
      updated_at: now
    },
    {
      id: 'p_4',
      user_id: 'u_admin_1',
      title: '年度实验室公共试剂采购与细胞库复苏核查',
      lead_name: '单老师',
      project_name: '实验室日常运维',
      start_date: '2026-11-15',
      end_date: '2026-12-05',
      status: 'completed',
      progress_percent: 100,
      description: '完成液氮罐冻存记录盘点，补充 FBS、胎牛血清及支原体检测试剂盒。',
      review_status: 'approved',
      reviewed_by: 'u_admin_2',
      reviewed_at: '2026-12-05T17:00:00Z',
      created_at: '2026-11-15T08:00:00Z',
      updated_at: '2026-12-05T17:00:00Z'
    }
  ];

  const logs = [
    {
      id: 'l_1',
      plan_id: 'p_1',
      user_id: 'u_member_1',
      week_label: '2026年第49周',
      log_date: '2026-12-05',
      content: '完成 MOI=5/10/20 三组感染，MOI=10 时阳性率达 72%，细胞活率 >90%。',
      next_step: '下周放大培养并进行流式分选。',
      created_at: '2026-12-05T17:30:00Z'
    },
    {
      id: 'l_2',
      plan_id: 'p_3',
      user_id: 'u_member_2',
      week_label: '2026年第50周',
      log_date: '2026-12-10',
      content: '已完成 12 只小鼠血氨测定，模型组显著升高（p<0.01）。',
      next_step: '按管理员建议补充阳性药物对照组的行为学复测。',
      created_at: '2026-12-10T11:20:00Z'
    }
  ];

  const comments = [
    {
      id: 'c_1',
      plan_id: 'p_1',
      author_id: 'u_admin_1',
      content: '实验设计清晰，MOI 梯度合理，同意按计划推进。',
      created_at: '2026-12-03T10:00:00Z'
    },
    {
      id: 'c_2',
      plan_id: 'p_3',
      author_id: 'u_admin_2',
      content: '建议补充阳性药物对照组并注明盲法评分人员，修改后重新提交审核。',
      created_at: '2026-12-09T16:15:00Z'
    }
  ];

  const attachments = [
    {
      id: 'a_1',
      plan_id: 'p_1',
      user_id: 'u_member_1',
      file_name: 'MOI梯度感染流式结果汇总.csv',
      file_size: 4280,
      mime_type: 'text/csv',
      data_url: 'data:text/csv;charset=utf-8,' + encodeURIComponent('MOI,GFP_Positive_%,Viability_%\n5,45.2,94.1\n10,72.4,91.8\n20,78.1,76.5\n'),
      created_at: '2026-12-05T17:35:00Z'
    }
  ];

  const projects = [
    { id: 'proj_1', name: '国青基金 - CLL1 筛选课题', code: 'NSFC-CLL1', description: 'CLL1 靶点筛选与功能验证项目', created_at: '2026-11-01T08:00:00Z' },
    { id: 'proj_2', name: '肝功能不全机制研究', code: 'HE-2026', description: '肝性脑病小鼠模型与血氨机制课题', created_at: '2026-11-02T08:00:00Z' },
    { id: 'proj_3', name: '实验室日常运维', code: 'LAB-OPS', description: '公共试剂采购与细胞库管理', created_at: '2026-11-03T08:00:00Z' }
  ];

  const approvals = [
    { id: 'ap_1', plan_id: 'p_1', admin_id: 'u_admin_1', decision: 'approved', updated_at: '2026-12-03T10:00:00Z' },
    { id: 'ap_2', plan_id: 'p_1', admin_id: 'u_admin_2', decision: 'approved', updated_at: '2026-12-03T11:30:00Z' },
    { id: 'ap_3', plan_id: 'p_2', admin_id: 'u_admin_1', decision: 'approved', updated_at: '2026-12-09T09:00:00Z' },
    { id: 'ap_4', plan_id: 'p_3', admin_id: 'u_admin_2', decision: 'needs_revision', updated_at: '2026-12-09T16:15:00Z' },
    { id: 'ap_5', plan_id: 'p_4', admin_id: 'u_admin_1', decision: 'approved', updated_at: '2026-12-05T16:00:00Z' },
    { id: 'ap_6', plan_id: 'p_4', admin_id: 'u_admin_2', decision: 'approved', updated_at: '2026-12-05T17:00:00Z' }
  ];

  const shares = [];

  return { users, projects, plans, approvals, shares, logs, comments, attachments, currentUserId: null };
}

export class DemoStore {
  constructor() {
    this.mode = 'demo';
    this.adminActionsEnabled = true;
    this._ensureInit();
  }

  _ensureInit() {
    if (!localStorage.getItem(STORAGE_KEY)) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(createSeedData()));
    }
  }

  _read() {
    this._ensureInit();
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  }

  _write(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  _stripPassword(u) {
    if (!u) return null;
    const { password, ...safe } = u;
    return safe;
  }

  _requireUser(state) {
    const user = state.users.find((u) => u.id === state.currentUserId);
    if (!user) throw new Error('请先登录');
    if (!user.is_active) throw new Error('您的账号已被管理员禁用，请联系实验室管理员。');
    return user;
  }

  async getSessionUser() {
    const state = this._read();
    if (!state.currentUserId) return null;
    const user = state.users.find((u) => u.id === state.currentUserId);
    if (!user || !user.is_active) {
      state.currentUserId = null;
      this._write(state);
      return null;
    }
    return this._stripPassword(user);
  }

  async signIn(email, password) {
    const state = this._read();
    const target = state.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!target || target.password !== password) {
      throw new Error('邮箱或密码错误（演示账号默认密码均为 password123）');
    }
    if (!target.is_active) {
      throw new Error('您的账号已被管理员禁用，请联系实验室管理员。');
    }
    state.currentUserId = target.id;
    this._write(state);
    return this._stripPassword(target);
  }

  async signUp(email, password, fullName) {
    const state = this._read();
    const cleanEmail = email.trim().toLowerCase();
    if (state.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      throw new Error('该邮箱已注册，请直接登录。');
    }
    if (!password || password.length < 6) {
      throw new Error('密码长度至少为 6 位。');
    }
    const newUser = {
      id: uid(),
      email: cleanEmail,
      password,
      full_name: fullName.trim() || cleanEmail.split('@')[0],
      role: 'member',
      is_active: true,
      created_at: new Date().toISOString()
    };
    state.users.push(newUser);
    state.currentUserId = newUser.id;
    this._write(state);
    return { needsEmailConfirm: false, user: this._stripPassword(newUser) };
  }

  async signOut() {
    const state = this._read();
    state.currentUserId = null;
    this._write(state);
  }

  async listPlans() {
    const state = this._read();
    const user = this._requireUser(state);
    const shares = state.shares || [];
    // 严格模拟 RLS：管理员看所有人，普通成员看自己的 + 管理员分享给自己的
    const visible = user.role === 'admin'
      ? state.plans
      : state.plans.filter(
          (p) => p.user_id === user.id || shares.some((s) => s.plan_id === p.id && s.shared_with === user.id)
        );

    return visible
      .map((p) => ({
        ...p,
        owner: this._stripPassword(state.users.find((u) => u.id === p.user_id)),
        reviewer: this._stripPassword(state.users.find((u) => u.id === p.reviewed_by)),
        approvals: (state.approvals || [])
          .filter((a) => a.plan_id === p.id)
          .map((a) => ({
            ...a,
            admin: this._stripPassword(state.users.find((u) => u.id === a.admin_id))
          })),
        shares: shares
          .filter((s) => s.plan_id === p.id)
          .map((s) => ({
            ...s,
            member: this._stripPassword(state.users.find((u) => u.id === s.shared_with))
          })),
        comments: (state.comments || [])
          .filter((c) => c.plan_id === p.id)
          .map((c) => ({
            ...c,
            author: this._stripPassword(state.users.find((u) => u.id === c.author_id))
          }))
      }))
      .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
  }

  async sharePlan(planId, targetUserId) {
    const state = this._read();
    const user = this._requireUser(state);
    if (user.role !== 'admin') throw new Error('仅管理员可分享计划');
    state.shares = state.shares || [];
    if (!state.shares.some((s) => s.plan_id === planId && s.shared_with === targetUserId)) {
      state.shares.push({
        id: uid(),
        plan_id: planId,
        shared_with: targetUserId,
        shared_by: user.id,
        created_at: new Date().toISOString()
      });
      this._write(state);
    }
  }

  async unsharePlan(planId, targetUserId) {
    const state = this._read();
    const user = this._requireUser(state);
    if (user.role !== 'admin') throw new Error('仅管理员可取消分享');
    state.shares = (state.shares || []).filter((s) => !(s.plan_id === planId && s.shared_with === targetUserId));
    this._write(state);
  }

  async listProjects() {
    const state = this._read();
    return state.projects || [];
  }

  async createProject(payload) {
    const state = this._read();
    const user = this._requireUser(state);
    if (user.role !== 'admin') throw new Error('仅管理员可创建项目');
    const name = payload.name.trim();
    state.projects = state.projects || [];
    if (state.projects.some((p) => p.name === name)) throw new Error('该项目名称已存在');
    const proj = {
      id: uid(),
      name,
      code: (payload.code || '').trim(),
      description: (payload.description || '').trim(),
      created_by: user.id,
      created_at: new Date().toISOString()
    };
    state.projects.push(proj);
    this._write(state);
    return proj;
  }

  async deleteProject(projectId) {
    const state = this._read();
    const user = this._requireUser(state);
    if (user.role !== 'admin') throw new Error('仅管理员可删除项目');
    state.projects = (state.projects || []).filter((p) => p.id !== projectId);
    this._write(state);
  }

  async listAdmins() {
    const state = this._read();
    return state.users.filter((u) => u.role === 'admin').map((u) => this._stripPassword(u));
  }

  async createPlan(payload) {
    const state = this._read();
    const user = this._requireUser(state);
    const now = new Date().toISOString();
    const plan = {
      id: uid(),
      user_id: user.id,
      title: payload.title,
      lead_name: payload.lead_name,
      project_name: payload.project_name || '',
      start_date: payload.start_date,
      end_date: payload.end_date,
      status: payload.status || 'not_started',
      progress_percent: Number(payload.progress_percent || 0),
      description: payload.description || '',
      review_status: 'pending',
      reviewed_by: null,
      reviewed_at: null,
      created_at: now,
      updated_at: now
    };
    state.plans.push(plan);
    this._write(state);
    return plan;
  }

  async updatePlan(planId, payload) {
    const state = this._read();
    const user = this._requireUser(state);
    const plan = state.plans.find((p) => p.id === planId);
    if (!plan) throw new Error('实验计划不存在');
    if (user.role !== 'admin' && plan.user_id !== user.id) throw new Error('无权修改他人计划');

    plan.title = payload.title;
    plan.lead_name = payload.lead_name;
    plan.project_name = payload.project_name || '';
    plan.start_date = payload.start_date;
    plan.end_date = payload.end_date;
    plan.status = payload.status;
    plan.progress_percent = Number(payload.progress_percent || 0);
    plan.description = payload.description || '';
    if (payload.resetReviewToPending && plan.review_status === 'needs_revision') {
      plan.review_status = 'pending';
      state.approvals = (state.approvals || []).filter((a) => a.plan_id !== planId);
    }
    plan.updated_at = new Date().toISOString();
    this._write(state);
    return plan;
  }

  async deletePlan(planId) {
    const state = this._read();
    const user = this._requireUser(state);
    const plan = state.plans.find((p) => p.id === planId);
    if (!plan) return;
    if (user.role !== 'admin' && plan.user_id !== user.id) throw new Error('无权删除他人计划');

    state.plans = state.plans.filter((p) => p.id !== planId);
    state.logs = state.logs.filter((l) => l.plan_id !== planId);
    state.comments = state.comments.filter((c) => c.plan_id !== planId);
    state.attachments = state.attachments.filter((a) => a.plan_id !== planId);
    this._write(state);
  }

  async castApproval(planId, decision) {
    const state = this._read();
    const user = this._requireUser(state);
    if (user.role !== 'admin') throw new Error('仅管理员可执行审批操作');
    const plan = state.plans.find((p) => p.id === planId);
    if (!plan) throw new Error('实验计划不存在');

    state.approvals = state.approvals || [];
    state.approvals = state.approvals.filter((a) => !(a.plan_id === planId && a.admin_id === user.id));
    if (decision !== 'withdraw') {
      state.approvals.push({
        id: uid(),
        plan_id: planId,
        admin_id: user.id,
        decision,
        updated_at: new Date().toISOString()
      });
    }

    const planVotes = state.approvals.filter((a) => a.plan_id === planId);
    const revCount = planVotes.filter((a) => a.decision === 'needs_revision').length;
    const appCount = planVotes.filter((a) => a.decision === 'approved').length;

    if (revCount > 0) plan.review_status = 'needs_revision';
    else if (appCount >= 2) plan.review_status = 'approved';
    else if (appCount === 1) plan.review_status = 'partial_approved';
    else plan.review_status = 'pending';

    plan.reviewed_by = planVotes.length ? user.id : null;
    plan.reviewed_at = planVotes.length ? new Date().toISOString() : null;
    plan.updated_at = new Date().toISOString();
    this._write(state);
    return plan;
  }

  async getPlanDetails(planId) {
    const state = this._read();
    const user = this._requireUser(state);
    const plan = state.plans.find((p) => p.id === planId);
    if (!plan) throw new Error('实验计划不存在');
    const isShared = (state.shares || []).some((s) => s.plan_id === planId && s.shared_with === user.id);
    if (user.role !== 'admin' && plan.user_id !== user.id && !isShared) throw new Error('无权查看他人计划');

    return {
      logs: state.logs
        .filter((l) => l.plan_id === planId)
        .sort((a, b) => (b.log_date || '').localeCompare(a.log_date || '')),
      comments: state.comments
        .filter((c) => c.plan_id === planId)
        .map((c) => ({
          ...c,
          author: this._stripPassword(state.users.find((u) => u.id === c.author_id))
        }))
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at)),
      attachments: state.attachments
        .filter((a) => a.plan_id === planId)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    };
  }

  async addProgressLog(planId, payload) {
    const state = this._read();
    const user = this._requireUser(state);
    const plan = state.plans.find((p) => p.id === planId);
    if (!plan || plan.user_id !== user.id) throw new Error('只能为自己的实验计划添加进展记录');

    const log = {
      id: uid(),
      plan_id: planId,
      user_id: user.id,
      week_label: payload.week_label,
      log_date: payload.log_date,
      content: payload.content,
      next_step: payload.next_step || '',
      created_at: new Date().toISOString()
    };
    state.logs.push(log);
    plan.updated_at = new Date().toISOString();
    this._write(state);
    return log;
  }

  async deleteProgressLog(logId) {
    const state = this._read();
    const user = this._requireUser(state);
    const log = state.logs.find((l) => l.id === logId);
    if (!log) return;
    if (user.role !== 'admin' && log.user_id !== user.id) throw new Error('无权删除');
    state.logs = state.logs.filter((l) => l.id !== logId);
    this._write(state);
  }

  async addComment(planId, content) {
    const state = this._read();
    const user = this._requireUser(state);
    const plan = state.plans.find((p) => p.id === planId);
    if (!plan) throw new Error('实验计划不存在');
    const isShared = (state.shares || []).some((s) => s.plan_id === planId && s.shared_with === user.id);
    if (user.role !== 'admin' && plan.user_id !== user.id && !isShared) throw new Error('无权批注他人计划');

    const comment = {
      id: uid(),
      plan_id: planId,
      author_id: user.id,
      content,
      created_at: new Date().toISOString()
    };
    state.comments.push(comment);
    this._write(state);
    return { ...comment, author: this._stripPassword(user) };
  }

  async deleteComment(commentId) {
    const state = this._read();
    const user = this._requireUser(state);
    const c = state.comments.find((x) => x.id === commentId);
    if (!c) return;
    if (user.role !== 'admin' && c.author_id !== user.id) throw new Error('无权删除');
    state.comments = state.comments.filter((x) => x.id !== commentId);
    this._write(state);
  }

  async uploadAttachment(planId, file) {
    const state = this._read();
    const user = this._requireUser(state);
    const plan = state.plans.find((p) => p.id === planId);
    if (!plan || plan.user_id !== user.id) throw new Error('只能为自己的实验计划上传附件');
    if (file.size > 3 * 1024 * 1024) {
      throw new Error('本地演示模式单个附件上限为 3MB（部署到 Supabase 后支持 20MB）');
    }

    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('读取文件失败'));
      reader.readAsDataURL(file);
    });

    const att = {
      id: uid(),
      plan_id: planId,
      user_id: user.id,
      file_name: file.name,
      file_size: file.size,
      mime_type: file.type || 'application/octet-stream',
      data_url: dataUrl,
      created_at: new Date().toISOString()
    };
    state.attachments.push(att);
    this._write(state);
    return att;
  }

  async getAttachmentDownloadUrl(attachment) {
    return attachment.data_url;
  }

  async deleteAttachment(attachment) {
    const state = this._read();
    const user = this._requireUser(state);
    if (user.role !== 'admin' && attachment.user_id !== user.id) throw new Error('无权删除附件');
    state.attachments = state.attachments.filter((a) => a.id !== attachment.id);
    this._write(state);
  }

  async listMembers() {
    const state = this._read();
    const user = this._requireUser(state);
    if (user.role !== 'admin') throw new Error('仅管理员可查看成员列表');
    return state.users.map((u) => this._stripPassword(u));
  }

  async adminResetPassword(targetUserId, newPassword) {
    const state = this._read();
    const user = this._requireUser(state);
    if (user.role !== 'admin') throw new Error('仅管理员可重置密码');
    if (!newPassword || newPassword.length < 6) throw new Error('新密码至少需要 6 位');
    const target = state.users.find((u) => u.id === targetUserId);
    if (!target) throw new Error('未找到该成员');
    target.password = newPassword;
    this._write(state);
    return { ok: true, message: '成员密码已重置（本地演示模式）' };
  }

  async adminToggleUserActive(targetUserId, isActive) {
    const state = this._read();
    const user = this._requireUser(state);
    if (user.role !== 'admin') throw new Error('仅管理员可修改账号状态');
    if (targetUserId === user.id) throw new Error('不能禁用当前正在使用的管理员账号');
    const target = state.users.find((u) => u.id === targetUserId);
    if (!target) throw new Error('未找到该成员');
    target.is_active = Boolean(isActive);
    this._write(state);
    return { ok: true, is_active: target.is_active };
  }

  resetDemoData() {
    localStorage.removeItem(STORAGE_KEY);
    this._ensureInit();
  }
}
