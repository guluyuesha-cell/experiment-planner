import { initStore } from './store.js';

// ===== 状态与常量 =====
let store = null;
let currentUser = null;
let allPlans = [];
let allMembers = [];
let allProjects = [];
let allAdmins = [];
let activePlanId = null;
let activeDetails = { logs: [], comments: [], attachments: [] };

const STATUS_MAP = {
  not_started: { label: '未开始', cls: 'badge-not-started' },
  in_progress: { label: '进行中', cls: 'badge-in-progress' },
  completed: { label: '已完成', cls: 'badge-completed' }
};

const REVIEW_MAP = {
  pending: { label: '待审批 (0/2)', cls: 'badge-pending' },
  partial_approved: { label: '1/2 待第2位同意', cls: 'badge-partial' },
  approved: { label: '2/2 双管理员通过', cls: 'badge-approved' },
  needs_revision: { label: '需修改', cls: 'badge-needs-revision' }
};

// ===== 工具函数 =====
const $ = (id) => document.getElementById(id);

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toast(message, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  $('toast-container').appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

function formatDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function currentWeekLabel() {
  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 1);
  const diffDays = Math.floor((now - startOfYear) / 86400000);
  const weekNum = Math.ceil((diffDays + startOfYear.getDay() + 1) / 7);
  return `${now.getFullYear()}年第${weekNum}周`;
}

function openModal(id) {
  $(id).classList.remove('hidden');
}

function closeModal(id) {
  $(id).classList.add('hidden');
}

// ===== 初始化 =====
async function boot() {
  store = await initStore();

  if (store.mode === 'demo') {
    $('demo-banner').classList.remove('hidden');
    $('demo-quick-login').classList.remove('hidden');
    $('mode-pill').textContent = '本地演示模式';
  } else {
    $('mode-pill').textContent = '云端 Supabase';
    $('mode-pill').classList.add('cloud');
  }

  bindEvents();

  try {
    currentUser = await store.getSessionUser();
  } catch (err) {
    toast(err.message, 'error');
    currentUser = null;
  }

  if (currentUser) {
    await enterApp();
  } else {
    showAuthView();
  }
}

function showAuthView() {
  $('app-view').classList.add('hidden');
  $('auth-view').classList.remove('hidden');
}

async function enterApp() {
  $('auth-view').classList.add('hidden');
  $('app-view').classList.remove('hidden');

  const isAdmin = currentUser.role === 'admin';
  $('current-user-name').textContent = currentUser.full_name || currentUser.email;
  const roleBadge = $('current-user-role');
  roleBadge.textContent = isAdmin ? '管理员' : '团队成员';
  roleBadge.className = `badge ${isAdmin ? 'badge-admin' : 'badge-member'}`;

  // 管理员与普通成员界面区分
  $('nav-plans').textContent = isAdmin ? '全员实验总览' : '我的实验计划';
  $('nav-projects').classList.toggle('hidden', !isAdmin);
  $('nav-members').classList.toggle('hidden', !isAdmin);
  $('plans-page-title').textContent = isAdmin ? '全员实验计划总览' : '我的实验计划';
  $('plans-page-desc').textContent = isAdmin
    ? '管理员视角：按项目区分管理全员实验计划，需两位管理员共同同意方可通过审批。'
    : '个人视角：您仅可查看和管理自己填写的实验计划，提交后需两位管理员共同同意方可通过。';
  $('filter-member').classList.toggle('hidden', !isAdmin);
  $('th-owner').classList.toggle('hidden', !isAdmin);

  switchNav('plans');
  await refreshAllData();
}

async function refreshAllData() {
  try {
    const [plans, projects, admins] = await Promise.all([
      store.listPlans(),
      store.listProjects(),
      store.listAdmins()
    ]);
    allPlans = plans;
    allProjects = projects;
    allAdmins = admins;

    populateProjectFiltersAndSelects();
    if (currentUser.role === 'admin') {
      allMembers = await store.listMembers();
      populateMemberFilter();
      renderProjectsTable();
      renderMembersTable();
    }
    renderPlans();
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ===== 导航切换 =====
function switchNav(tab) {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === tab);
  });
  $('page-plans').classList.toggle('hidden', tab !== 'plans');
  $('page-projects').classList.toggle('hidden', tab !== 'projects');
  $('page-members').classList.toggle('hidden', tab !== 'members');
  if (tab === 'projects' && currentUser?.role === 'admin') {
    renderProjectsTable();
  }
  if (tab === 'members' && currentUser?.role === 'admin') {
    $('admin-api-warning').classList.toggle('hidden', store.adminActionsEnabled);
    renderMembersTable();
  }
}

// ===== 项目筛选与下拉 =====
function getAllProjectNames() {
  const set = new Set();
  const isAdmin = currentUser?.role === 'admin';
  // 管理员可看到所有已建项目；普通成员仅能看到自己有权限访问的计划所对应的项目名称
  if (isAdmin) {
    for (const p of allProjects) {
      if (p.name) set.add(p.name);
    }
  }
  for (const plan of allPlans) {
    const name = (plan.project_name || '').trim();
    if (name) set.add(name);
  }
  return Array.from(set);
}

function getVisibleProjectsForSelect() {
  if (currentUser?.role === 'admin') return allProjects;
  const allowedNames = new Set(getAllProjectNames());
  return allProjects.filter((p) => allowedNames.has(p.name));
}

function populateProjectFiltersAndSelects() {
  const names = getAllProjectNames();
  const filterSel = $('filter-project');
  const prevFilter = filterSel.value;
  filterSel.innerHTML = '<option value="">全部项目</option>' +
    names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('') +
    '<option value="__unassigned__">未归类项目</option>';
  filterSel.value = prevFilter;

  const visibleProjects = getVisibleProjectsForSelect();
  const modalSel = $('plan-project-select');
  const prevModal = modalSel.value;
  modalSel.innerHTML =
    visibleProjects.map((p) => `<option value="${esc(p.id)}" data-name="${esc(p.name)}">${esc(p.name)}${p.code ? ` (${esc(p.code)})` : ''}</option>`).join('') +
    '<option value="__custom__">自定义填写项目名称...</option>';
  if (prevModal) modalSel.value = prevModal;

  renderProjectSheetTabs();
}

function renderProjectSheetTabs() {
  const bar = $('project-sheet-bar');
  if (!bar) return;
  const activeVal = $('filter-project').value;
  const names = getAllProjectNames();
  const countByName = {};
  let unassignedCount = 0;
  for (const p of allPlans) {
    const k = (p.project_name || '').trim();
    if (k) countByName[k] = (countByName[k] || 0) + 1;
    else unassignedCount++;
  }

  let html = `
    <button type="button" class="sheet-tab ${activeVal === '' ? 'active' : ''}" data-sheet-project="">
      <span>📑 全部项目</span>
      <span class="sheet-tab-count">${allPlans.length}</span>
    </button>
  `;

  names.forEach((n, idx) => {
    const label = /^项目\s*\d+/.test(n) ? n : `项目${idx + 1}：${n}`;
    html += `
      <button type="button" class="sheet-tab ${activeVal === n ? 'active' : ''}" data-sheet-project="${esc(n)}">
        <span>📁 ${esc(label)}</span>
        <span class="sheet-tab-count">${countByName[n] || 0}</span>
      </button>
    `;
  });

  if (unassignedCount > 0) {
    html += `
      <button type="button" class="sheet-tab ${activeVal === '__unassigned__' ? 'active' : ''}" data-sheet-project="__unassigned__">
        <span>未归类</span>
        <span class="sheet-tab-count">${unassignedCount}</span>
      </button>
    `;
  }

  if (currentUser?.role === 'admin') {
    html += `<button type="button" class="sheet-tab sheet-tab-add" id="btn-sheet-add-project">+ 新建项目表</button>`;
  }

  bar.innerHTML = html;
}

function getDualAdminSlots(plan) {
  const votes = plan.approvals || [];
  const slots = [];
  const seenIds = new Set();

  // 先放已注册的管理员（最多2位）
  for (const adm of allAdmins) {
    seenIds.add(adm.id);
    const vote = votes.find((v) => v.admin_id === adm.id);
    slots.push({
      label: adm.full_name || adm.email,
      decision: vote ? vote.decision : 'pending',
      updated_at: vote ? vote.updated_at : null
    });
  }
  // 补充已有投票但不在 allAdmins 的情况
  for (const v of votes) {
    if (!seenIds.has(v.admin_id)) {
      slots.push({
        label: v.admin?.full_name || v.admin?.email || '管理员',
        decision: v.decision,
        updated_at: v.updated_at
      });
    }
  }
  // 如果目前只有 1 位管理员注册，补齐第 2 位占位提示
  while (slots.length < 2) {
    slots.push({
      label: `管理员 ${slots.length + 1}（未注册）`,
      decision: 'pending',
      updated_at: null
    });
  }
  return slots;
}

// ===== 筛选与渲染实验计划 =====
function populateMemberFilter() {
  const select = $('filter-member');
  const prev = select.value;
  select.innerHTML = '<option value="">全部成员</option>' +
    allMembers.map((m) => `<option value="${esc(m.id)}">${esc(m.full_name || m.email)} (${m.role === 'admin' ? '管理员' : '成员'})</option>`).join('');
  select.value = prev;
}

function getFilteredPlans() {
  const q = $('filter-search').value.trim().toLowerCase();
  const projectFilter = $('filter-project').value;
  const memberId = $('filter-member').value;
  const status = $('filter-status').value;
  const review = $('filter-review').value;
  const dateFrom = $('filter-date-from').value;
  const dateTo = $('filter-date-to').value;

  return allPlans.filter((p) => {
    if (q) {
      const hay = `${p.title} ${p.project_name} ${p.lead_name} ${p.description} ${p.owner?.full_name || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (projectFilter) {
      const pName = (p.project_name || '').trim();
      if (projectFilter === '__unassigned__') {
        if (pName) return false;
      } else if (pName !== projectFilter) {
        return false;
      }
    }
    if (memberId && p.user_id !== memberId) return false;
    if (status && p.status !== status) return false;
    if (review && p.review_status !== review) return false;
    if (dateFrom && p.end_date < dateFrom) return false;
    if (dateTo && p.start_date > dateTo) return false;
    return true;
  });
}

function renderPlanRow(p, isAdmin) {
  const st = STATUS_MAP[p.status] || STATUS_MAP.not_started;
  const rv = REVIEW_MAP[p.review_status] || REVIEW_MAP.pending;
  const ownerName = p.owner?.full_name || p.owner?.email || '-';
  const isSharedToMe = !isAdmin && p.user_id !== currentUser.id;
  const canEdit = isAdmin || p.user_id === currentUser.id;
  const shareCount = (p.shares || []).length;
  const slots = getDualAdminSlots(p);
  const slotHtml = slots.map((s) => {
    const icon = s.decision === 'approved' ? '✓' : s.decision === 'needs_revision' ? '✎' : '⏳';
    return `<span class="approval-mini-chip ${s.decision}">${icon} ${esc(s.label)}</span>`;
  }).join('');

  const comments = [...(p.comments || [])].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const latestComment = comments[0] || null;
  const latestFromAdmin = latestComment?.author?.role === 'admin';
  const titleCommentBadge = comments.length > 0
    ? `<span class="plan-comment-alert ${latestFromAdmin ? 'admin-alert' : ''}" data-action="comments" data-id="${esc(p.id)}" title="点击查看全部批注与点评">💬 ${latestFromAdmin ? '管理员批注' : '批注'} (${comments.length})</span>`
    : '';
  const titleInlineComment = latestComment
    ? `<div class="plan-inline-comment ${latestFromAdmin ? 'admin-comment' : ''}" data-action="comments" data-id="${esc(p.id)}" title="点击查看并回复批注"><strong>${esc(latestComment.author?.full_name || latestComment.author?.email || '用户')}：</strong>${esc(latestComment.content)}</div>`
    : '';

  let commentsHtml = '<span class="comment-preview-empty">暂无批注</span>';
  if (comments.length > 0) {
    const latestTwo = comments.slice(0, 2);
    commentsHtml = latestTwo.map((c) => {
      const authorName = c.author?.full_name || c.author?.email || '用户';
      return `<div class="comment-preview-item" title="${esc(authorName + '：' + c.content)}"><strong>${esc(authorName)}：</strong>${esc(c.content)}</div>`;
    }).join('');
    if (comments.length > 2) {
      commentsHtml += `<span class="comment-preview-more">共 ${comments.length} 条批注，点击查看全部 →</span>`;
    }
  }

  return `
    <tr>
      <td>
        <div class="plan-title-head">
          <div class="plan-title-cell" data-action="detail" data-id="${esc(p.id)}">
            ${esc(p.title)}
            ${isSharedToMe ? '<span class="badge badge-shared" style="margin-left:6px;">🔗 管理员分享</span>' : ''}
            ${isAdmin && shareCount > 0 ? `<span class="badge badge-shared" style="margin-left:6px;">🔗 已分享 ${shareCount} 人</span>` : ''}
          </div>
          ${titleCommentBadge}
        </div>
        ${titleInlineComment}
        <div class="plan-project-sub">
          📁 ${esc(p.project_name || '未归类项目')}
          ${isSharedToMe ? ` · 原提交人：${esc(ownerName)}` : ''}
        </div>
      </td>
      <td>${esc(p.lead_name)}</td>
      ${isAdmin ? `<td>${esc(ownerName)}</td>` : ''}
      <td style="white-space:nowrap;">${esc(p.start_date)} ~ ${esc(p.end_date)}</td>
      <td>
        <span class="badge ${st.cls}">${st.label}</span>
        <div class="progress-wrap">
          <div class="progress-bar"><div class="progress-fill" style="width:${Number(p.progress_percent || 0)}%"></div></div>
          <span class="progress-text">${Number(p.progress_percent || 0)}%</span>
        </div>
      </td>
      <td>
        <span class="badge ${rv.cls}">${rv.label}</span>
        <div class="approval-mini-list">${slotHtml}</div>
      </td>
      <td>
        <div class="comment-preview-box" data-action="comments" data-id="${esc(p.id)}">${commentsHtml}</div>
      </td>
      <td class="no-print text-right">
        <div class="row-actions">
          <button class="btn btn-xs btn-outline" data-action="detail" data-id="${esc(p.id)}">详情</button>
          ${canEdit ? `<button class="btn btn-xs btn-outline" data-action="edit" data-id="${esc(p.id)}">编辑</button>` : ''}
          ${canEdit ? `<button class="btn btn-xs btn-danger-outline" data-action="delete" data-id="${esc(p.id)}">删除</button>` : ''}
        </div>
      </td>
    </tr>
  `;
}

function renderPlans() {
  renderProjectSheetTabs();
  const filtered = getFilteredPlans();
  const isAdmin = currentUser.role === 'admin';
  const activeSheet = $('filter-project').value;
  // 仅在「全部项目」视图下按项目分组；切换到单个项目 Sheet 时直接平铺展示该项目的表格
  const groupByProject = $('toggle-group-project').checked && activeSheet === '';

  // 更新统计卡片（基于当前筛选结果）
  $('stat-total').textContent = filtered.length;
  $('stat-in-progress').textContent = filtered.filter((p) => p.status === 'in_progress').length;
  $('stat-completed').textContent = filtered.filter((p) => p.status === 'completed').length;
  $('stat-pending').textContent = filtered.filter((p) => p.review_status !== 'approved').length;

  const tbody = $('plans-tbody');
  const emptyEl = $('plans-empty');

  if (filtered.length === 0) {
    tbody.innerHTML = '';
    emptyEl.classList.remove('hidden');
    return;
  }

  emptyEl.classList.add('hidden');
  if (!groupByProject) {
    tbody.innerHTML = filtered.map((p) => renderPlanRow(p, isAdmin)).join('');
    return;
  }

  // 按项目分组渲染
  const groups = new Map();
  for (const p of filtered) {
    const key = (p.project_name || '').trim() || '未归类项目';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }

  const colSpan = isAdmin ? 8 : 7;
  const allNames = getAllProjectNames();
  let html = '';
  for (const [projectName, list] of groups.entries()) {
    const approvedCnt = list.filter((x) => x.review_status === 'approved').length;
    const pIdx = allNames.indexOf(projectName);
    const groupLabel = pIdx >= 0 && !/^项目\s*\d+/.test(projectName)
      ? `项目${pIdx + 1}：${projectName}`
      : projectName;
    html += `
      <tr class="project-group-row">
        <td colspan="${colSpan}">
          📁 ${esc(groupLabel)}
          <span class="project-group-count">共 ${list.length} 条计划 · 已双签通过 ${approvedCnt} 条</span>
        </td>
      </tr>
    `;
    html += list.map((p) => renderPlanRow(p, isAdmin)).join('');
  }
  tbody.innerHTML = html;
}

// ===== 新建 / 编辑实验计划 =====
function syncProjectCustomVisibility() {
  const isCustom = $('plan-project-select').value === '__custom__';
  $('plan-project-custom-wrap').classList.toggle('hidden', !isCustom);
  $('plan-project').required = isCustom;
}

function openPlanModal(plan = null) {
  populateProjectFiltersAndSelects();
  $('plan-id').value = plan ? plan.id : '';
  $('plan-modal-title').textContent = plan ? '编辑实验计划' : '新建实验计划';
  $('plan-title').value = plan ? plan.title : '';
  $('plan-lead').value = plan ? plan.lead_name : (currentUser.full_name || '');

  const visibleProjects = getVisibleProjectsForSelect();
  const activeSheet = $('filter-project').value;
  const activeSheetProj = activeSheet && activeSheet !== '__unassigned__'
    ? visibleProjects.find((pr) => pr.name === activeSheet)
    : null;
  const matchedProj = plan
    ? visibleProjects.find((pr) => (plan.project_id && pr.id === plan.project_id) || (plan.project_name && pr.name === plan.project_name))
    : (activeSheetProj || (visibleProjects.length > 0 ? visibleProjects[0] : null));

  if (matchedProj) {
    $('plan-project-select').value = matchedProj.id;
    $('plan-project').value = matchedProj.name;
  } else {
    $('plan-project-select').value = '__custom__';
    $('plan-project').value = plan ? plan.project_name : (activeSheet && activeSheet !== '__unassigned__' ? activeSheet : '');
  }
  syncProjectCustomVisibility();

  $('plan-start').value = plan ? plan.start_date : todayStr();
  $('plan-end').value = plan ? plan.end_date : todayStr();
  $('plan-status').value = plan ? plan.status : 'not_started';
  $('plan-progress').value = plan ? plan.progress_percent : 0;
  $('plan-progress-val').textContent = `${plan ? plan.progress_percent : 0}%`;
  $('plan-desc').value = plan ? plan.description : '';

  const showResubmit = Boolean(plan && plan.review_status === 'needs_revision' && currentUser.role !== 'admin');
  $('resubmit-checkbox-wrap').classList.toggle('hidden', !showResubmit);
  $('plan-resubmit').checked = true;

  openModal('plan-modal');
}

async function handlePlanSubmit(e) {
  e.preventDefault();
  const id = $('plan-id').value;
  const start = $('plan-start').value;
  const end = $('plan-end').value;
  if (end < start) {
    toast('结束日期不能早于开始日期', 'error');
    return;
  }

  const selVal = $('plan-project-select').value;
  let projectId = null;
  let projectName = '';
  if (selVal === '__custom__') {
    projectName = $('plan-project').value.trim();
    if (!projectName) {
      toast('请填写所属项目名称', 'error');
      return;
    }
  } else {
    const proj = allProjects.find((p) => p.id === selVal);
    projectId = proj ? proj.id : null;
    projectName = proj ? proj.name : '';
  }

  const payload = {
    title: $('plan-title').value.trim(),
    lead_name: $('plan-lead').value.trim(),
    project_id: projectId,
    project_name: projectName,
    start_date: start,
    end_date: end,
    status: $('plan-status').value,
    progress_percent: Number($('plan-progress').value),
    description: $('plan-desc').value.trim(),
    resetReviewToPending: !$('resubmit-checkbox-wrap').classList.contains('hidden') && $('plan-resubmit').checked
  };

  try {
    if (id) {
      await store.updatePlan(id, payload);
      toast('实验计划已更新', 'success');
    } else {
      await store.createPlan(payload);
      toast('实验计划已创建', 'success');
    }
    closeModal('plan-modal');
    await refreshAllData();
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function handleDeletePlan(planId) {
  const plan = allPlans.find((p) => p.id === planId);
  if (!plan) return;
  if (!confirm(`确定要删除实验计划「${plan.title}」吗？关联的进展记录、批注与附件将一并删除。`)) return;
  try {
    await store.deletePlan(planId);
    toast('已删除实验计划', 'success');
    await refreshAllData();
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ===== 实验详情（进展 / 附件 / 审核与批注） =====
async function openDetailModal(planId, defaultTab = 'logs') {
  activePlanId = planId;
  const plan = allPlans.find((p) => p.id === planId);
  if (!plan) return;

  renderDetailHeader(plan);
  switchDetailTab(defaultTab);
  openModal('detail-modal');

  // 预设每周进展默认值
  $('log-week').value = currentWeekLabel();
  $('log-date').value = todayStr();

  await refreshPlanDetails();
}

function renderDetailHeader(plan) {
  const isAdmin = currentUser.role === 'admin';
  const isOwner = plan.user_id === currentUser.id;
  const st = STATUS_MAP[plan.status] || STATUS_MAP.not_started;
  const rv = REVIEW_MAP[plan.review_status] || REVIEW_MAP.pending;

  $('detail-title').textContent = plan.title;
  $('detail-meta').textContent =
    `负责人：${plan.lead_name} ｜ 所属课题：${plan.project_name || '未填写'} ｜ 起止时间：${plan.start_date} ~ ${plan.end_date}` +
    (isAdmin && plan.owner ? ` ｜ 提交人：${plan.owner.full_name || plan.owner.email}` : '');

  const isSharedToMe = !isAdmin && !isOwner;
  $('detail-badges').innerHTML = `
    <span class="badge ${st.cls}">${st.label} (${plan.progress_percent}%)</span>
    <span class="badge ${rv.cls}">审批：${rv.label}</span>
    ${isSharedToMe ? '<span class="badge badge-shared">🔗 管理员分享给您（只读 + 可批注）</span>' : ''}
  `;
  $('detail-desc').textContent = plan.description || '暂无详细说明。';

  // 双管理员审批进度展示（全员可见）
  const slots = getDualAdminSlots(plan);
  $('dual-approval-slots').innerHTML = slots.map((s) => {
    const badgeCls = s.decision === 'approved' ? 'badge-approved' : s.decision === 'needs_revision' ? 'badge-needs-revision' : 'badge-pending';
    const statusText = s.decision === 'approved' ? '✓ 已同意' : s.decision === 'needs_revision' ? '✎ 需修改' : '⏳ 待审批';
    return `
      <div class="approval-slot ${s.decision}">
        <div>
          <strong>${esc(s.label)}</strong>
          ${s.updated_at ? `<div class="timeline-date">${formatDateTime(s.updated_at)}</div>` : ''}
        </div>
        <span class="badge ${badgeCls}">${statusText}</span>
      </div>
    `;
  }).join('');

  // 管理员审批操作栏
  $('admin-review-bar').classList.toggle('hidden', !isAdmin);
  if (isAdmin) {
    const myVote = (plan.approvals || []).find((a) => a.admin_id === currentUser.id);
    const myText = myVote
      ? (myVote.decision === 'approved' ? '您当前已「同意通过」' : '您当前已标记「需修改」')
      : '您尚未表态';
    $('review-info-text').textContent = myText;
  }

  // 管理员专属：向指定成员分享计划
  $('admin-share-bar').classList.toggle('hidden', !isAdmin);
  if (isAdmin) {
    renderShareSection(plan);
  }

  // 仅计划本人可添加每周进展和上传附件
  $('log-form').classList.toggle('hidden', !isOwner);
  $('attachment-upload-box').classList.toggle('hidden', !isOwner);
}

function renderShareSection(plan) {
  const shares = plan.shares || [];
  const sharedIds = new Set(shares.map((s) => s.shared_with));
  const candidates = allMembers.filter(
    (m) => m.role !== 'admin' && m.is_active && m.id !== plan.user_id && !sharedIds.has(m.id)
  );

  const sel = $('share-member-select');
  sel.innerHTML = candidates.length
    ? '<option value="">选择要开放的成员...</option>' +
      candidates.map((m) => `<option value="${esc(m.id)}">${esc(m.full_name || m.email)} (${esc(m.email)})</option>`).join('')
    : '<option value="">暂无其他可分享成员</option>';

  const listEl = $('share-members-list');
  if (shares.length === 0) {
    listEl.innerHTML = '<span class="share-hint">当前尚未分享给其他成员（仅原提交人与两位管理员可见）。</span>';
  } else {
    listEl.innerHTML = shares.map((s) => {
      const name = s.member?.full_name || s.member?.email || '成员';
      return `
        <span class="share-chip">
          <span>👤 ${esc(name)}</span>
          <button type="button" data-unshare-user="${esc(s.shared_with)}" title="取消分享">✕</button>
        </span>
      `;
    }).join('');
  }
}

function switchDetailTab(tab) {
  document.querySelectorAll('.detail-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.detailTab === tab);
  });
  $('panel-logs').classList.toggle('hidden', tab !== 'logs');
  $('panel-attachments').classList.toggle('hidden', tab !== 'attachments');
  $('panel-comments').classList.toggle('hidden', tab !== 'comments');
}

async function refreshPlanDetails() {
  if (!activePlanId) return;
  try {
    activeDetails = await store.getPlanDetails(activePlanId);
    renderLogsList();
    renderAttachmentsList();
    renderCommentsList();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function renderLogsList() {
  const logs = activeDetails.logs || [];
  $('count-logs').textContent = logs.length;
  const el = $('logs-list');
  if (logs.length === 0) {
    el.innerHTML = '<div class="muted-empty">暂无每周进展记录</div>';
    return;
  }
  const isAdmin = currentUser.role === 'admin';
  el.innerHTML = logs.map((l) => {
    const canDel = isAdmin || l.user_id === currentUser.id;
    return `
      <div class="timeline-item">
        <div class="timeline-head">
          <div>
            <span class="timeline-week">${esc(l.week_label)}</span>
            <span class="timeline-date"> · ${esc(l.log_date)}</span>
          </div>
          ${canDel ? `<button class="btn btn-xs btn-ghost" data-del-log="${esc(l.id)}">删除</button>` : ''}
        </div>
        <p class="timeline-content">${esc(l.content)}</p>
        ${l.next_step ? `<p class="timeline-next"><strong>下周计划/问题：</strong>${esc(l.next_step)}</p>` : ''}
      </div>
    `;
  }).join('');
}

function renderAttachmentsList() {
  const list = activeDetails.attachments || [];
  $('count-attachments').textContent = list.length;
  const el = $('attachments-list');
  if (list.length === 0) {
    el.innerHTML = '<div class="muted-empty">暂无实验附件</div>';
    return;
  }
  const isAdmin = currentUser.role === 'admin';
  el.innerHTML = list.map((a) => {
    const canDel = isAdmin || a.user_id === currentUser.id;
    return `
      <div class="attachment-item">
        <div class="attachment-info">
          <div class="attachment-name">📄 ${esc(a.file_name)}</div>
          <div class="attachment-meta">${formatBytes(a.file_size)} · 上传于 ${formatDateTime(a.created_at)}</div>
        </div>
        <div class="row-actions">
          <button class="btn btn-xs btn-outline" data-dl-att="${esc(a.id)}">下载</button>
          ${canDel ? `<button class="btn btn-xs btn-danger-outline" data-del-att="${esc(a.id)}">删除</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

function renderCommentsList() {
  const list = activeDetails.comments || [];
  $('count-comments').textContent = list.length;
  const el = $('comments-list');
  if (list.length === 0) {
    el.innerHTML = '<div class="muted-empty">暂无批注或点评</div>';
    return;
  }
  const isAdmin = currentUser.role === 'admin';
  el.innerHTML = list.map((c) => {
    const fromAdmin = c.author?.role === 'admin';
    const canDel = isAdmin || c.author_id === currentUser.id;
    return `
      <div class="comment-item ${fromAdmin ? 'from-admin' : ''}">
        <div class="comment-head">
          <div class="comment-author">
            <span>${esc(c.author?.full_name || c.author?.email || '未知用户')}</span>
            <span class="badge ${fromAdmin ? 'badge-admin' : 'badge-member'}">${fromAdmin ? '管理员' : '成员'}</span>
          </div>
          <div>
            <span class="timeline-date">${formatDateTime(c.created_at)}</span>
            ${canDel ? `<button class="btn btn-xs btn-ghost" data-del-comment="${esc(c.id)}">删除</button>` : ''}
          </div>
        </div>
        <div class="comment-body">${esc(c.content)}</div>
      </div>
    `;
  }).join('');
}

// ===== 导出 Excel / CSV =====
function buildExportRows() {
  return getFilteredPlans().map((p) => {
    const slots = getDualAdminSlots(p);
    const approvalSummary = slots
      .map((s) => `${s.label}:${s.decision === 'approved' ? '同意' : s.decision === 'needs_revision' ? '需修改' : '待审批'}`)
      .join(' / ');
    const commentsText = (p.comments || [])
      .map((c) => `${c.author?.full_name || c.author?.email || '用户'}：${c.content}`)
      .join(' | ');
    return {
      所属项目: p.project_name || '未归类项目',
      实验名称: p.title,
      负责人: p.lead_name,
      提交成员: p.owner?.full_name || p.owner?.email || '',
      开始日期: p.start_date,
      结束日期: p.end_date,
      执行状态: (STATUS_MAP[p.status] || {}).label || p.status,
      完成进度: `${p.progress_percent}%`,
      双管理员审批状态: (REVIEW_MAP[p.review_status] || {}).label || p.review_status,
      两位管理员明细: approvalSummary,
      批注内容: commentsText,
      实验内容与备注: p.description || '',
      最近更新时间: formatDateTime(p.updated_at)
    };
  });
}

function exportCSV() {
  const rows = buildExportRows();
  if (rows.length === 0) return toast('当前没有可导出的实验计划', 'error');
  const headers = Object.keys(rows[0]);
  const csvLines = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(','))
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `实验计划汇总_${todayStr()}.csv`);
  toast('已导出 CSV 文件', 'success');
}

function exportExcel() {
  const rows = buildExportRows();
  if (rows.length === 0) return toast('当前没有可导出的实验计划', 'error');
  if (window.XLSX) {
    const ws = window.XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 28 }, { wch: 22 }, { wch: 12 }, { wch: 14 },
      { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 10 },
      { wch: 10 }, { wch: 36 }, { wch: 18 }
    ];
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, '实验计划');
    window.XLSX.writeFile(wb, `实验计划汇总_${todayStr()}.xlsx`);
    toast('已导出 Excel (.xlsx) 文件', 'success');
  } else {
    exportCSV();
  }
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ===== 管理员：项目管理 =====
function renderProjectsTable() {
  const tbody = $('projects-tbody');
  if (!tbody) return;
  if (allProjects.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="muted-empty">暂无项目，请在上方创建您的第一个科研项目。</td></tr>';
    return;
  }
  const countByName = {};
  for (const p of allPlans) {
    const k = (p.project_name || '').trim();
    if (k) countByName[k] = (countByName[k] || 0) + 1;
  }
  tbody.innerHTML = allProjects.map((pr) => `
    <tr>
      <td><strong>📁 ${esc(pr.name)}</strong></td>
      <td>${esc(pr.code || '-')}</td>
      <td>${esc(pr.description || '-')}</td>
      <td>${countByName[pr.name] || 0} 条</td>
      <td class="text-right">
        <button class="btn btn-xs btn-danger-outline" data-del-project="${esc(pr.id)}">删除</button>
      </td>
    </tr>
  `).join('');
}

// ===== 管理员：成员账号管理 =====
function renderMembersTable() {
  const tbody = $('members-tbody');
  if (!tbody) return;
  const planCountByUser = {};
  for (const p of allPlans) {
    planCountByUser[p.user_id] = (planCountByUser[p.user_id] || 0) + 1;
  }

  tbody.innerHTML = allMembers.map((m) => {
    const isSelf = m.id === currentUser.id;
    const isAdmin = m.role === 'admin';
    return `
      <tr>
        <td><strong>${esc(m.full_name || '-')}</strong> ${isSelf ? '<span class="badge badge-member">当前账号</span>' : ''}</td>
        <td>${esc(m.email)}</td>
        <td><span class="badge ${isAdmin ? 'badge-admin' : 'badge-member'}">${isAdmin ? '管理员' : '普通成员'}</span></td>
        <td><span class="badge ${m.is_active ? 'badge-completed' : 'badge-disabled'}">${m.is_active ? '正常' : '已禁用'}</span></td>
        <td>${planCountByUser[m.id] || 0} 条</td>
        <td>${formatDateTime(m.created_at)}</td>
        <td class="text-right">
          <div class="row-actions">
            <button class="btn btn-xs btn-outline" data-member-reset="${esc(m.id)}">重置密码</button>
            ${!isSelf
              ? `<button class="btn btn-xs ${m.is_active ? 'btn-danger-outline' : 'btn-success'}" data-member-toggle="${esc(m.id)}" data-next-active="${m.is_active ? 'false' : 'true'}">${m.is_active ? '禁用账号' : '恢复启用'}</button>`
              : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// ===== 事件绑定 =====
function bindEvents() {
  // 登录 / 注册 Tab
  document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.authTab;
      document.querySelectorAll('[data-auth-tab]').forEach((b) => b.classList.toggle('active', b === btn));
      $('login-form').classList.toggle('hidden', tab !== 'login');
      $('register-form').classList.toggle('hidden', tab !== 'register');
    });
  });

  // 登录表单
  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      currentUser = await store.signIn($('login-email').value, $('login-password').value);
      toast(`欢迎回来，${currentUser.full_name || currentUser.email}`, 'success');
      await enterApp();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // 注册表单
  $('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await store.signUp(
        $('reg-email').value,
        $('reg-password').value,
        $('reg-name').value
      );
      if (res.needsEmailConfirm) {
        toast(res.message, 'success');
        $('tab-login').click();
      } else {
        currentUser = res.user;
        toast('注册成功，已自动登录', 'success');
        await enterApp();
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // 演示账号一键登录
  document.querySelectorAll('[data-demo-email]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        currentUser = await store.signIn(btn.dataset.demoEmail, 'password123');
        toast(`已切换至：${currentUser.full_name}`, 'success');
        await enterApp();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });

  // 重置演示数据
  $('btn-reset-demo').addEventListener('click', async () => {
    if (!confirm('确定要重置本地演示数据并退出当前演示账号吗？')) return;
    store.resetDemoData();
    currentUser = null;
    showAuthView();
    toast('演示数据已恢复初始状态', 'success');
  });

  // 退出登录
  $('btn-logout').addEventListener('click', async () => {
    await store.signOut();
    currentUser = null;
    allPlans = [];
    allMembers = [];
    showAuthView();
    toast('已退出登录');
  });

  // 主导航
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchNav(btn.dataset.nav));
  });

  // 筛选器
  ['filter-search', 'filter-project', 'filter-member', 'filter-status', 'filter-review', 'filter-date-from', 'filter-date-to']
    .forEach((id) => $(id).addEventListener('input', renderPlans));
  $('toggle-group-project').addEventListener('change', renderPlans);
  $('plan-project-select').addEventListener('change', syncProjectCustomVisibility);

  $('btn-clear-filters').addEventListener('click', () => {
    $('filter-search').value = '';
    $('filter-project').value = '';
    $('filter-member').value = '';
    $('filter-status').value = '';
    $('filter-review').value = '';
    $('filter-date-from').value = '';
    $('filter-date-to').value = '';
    renderPlans();
  });

  // Excel 风格项目分页标签栏点击事件
  $('project-sheet-bar').addEventListener('click', (e) => {
    const addBtn = e.target.closest('#btn-sheet-add-project');
    if (addBtn) {
      switchNav('projects');
      setTimeout(() => $('new-project-name')?.focus(), 50);
      return;
    }
    const tabBtn = e.target.closest('[data-sheet-project]');
    if (!tabBtn) return;
    $('filter-project').value = tabBtn.dataset.sheetProject;
    renderPlans();
  });

  // 管理员：分享 / 取消分享计划给指定成员
  $('btn-add-share').addEventListener('click', async () => {
    const targetUserId = $('share-member-select').value;
    if (!activePlanId || !targetUserId) {
      toast('请先选择一位要分享的成员', 'error');
      return;
    }
    try {
      await store.sharePlan(activePlanId, targetUserId);
      toast('已向该成员开放本条实验计划', 'success');
      await refreshAllData();
      const updated = allPlans.find((p) => p.id === activePlanId);
      if (updated) renderDetailHeader(updated);
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('share-members-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-unshare-user]');
    if (!btn || !activePlanId) return;
    try {
      await store.unsharePlan(activePlanId, btn.dataset.unshareUser);
      toast('已取消对该成员的分享', 'success');
      await refreshAllData();
      const updated = allPlans.find((p) => p.id === activePlanId);
      if (updated) renderDetailHeader(updated);
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // 管理员：创建 / 删除项目
  $('project-create-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await store.createProject({
        name: $('new-project-name').value,
        code: $('new-project-code').value,
        description: $('new-project-desc').value
      });
      $('new-project-name').value = '';
      $('new-project-code').value = '';
      $('new-project-desc').value = '';
      toast('项目已创建', 'success');
      await refreshAllData();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('projects-tbody').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-del-project]');
    if (!btn) return;
    const pr = allProjects.find((x) => x.id === btn.dataset.delProject);
    if (!pr || !confirm(`确定删除项目「${pr.name}」吗？（已关联的实验计划不会被删除）`)) return;
    try {
      await store.deleteProject(pr.id);
      toast('项目已删除', 'success');
      await refreshAllData();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // 导出与打印
  $('btn-export-xlsx').addEventListener('click', exportExcel);
  $('btn-export-csv').addEventListener('click', exportCSV);
  $('btn-print').addEventListener('click', () => window.print());

  // 新建计划
  $('btn-new-plan').addEventListener('click', () => openPlanModal(null));
  $('btn-empty-new').addEventListener('click', () => openPlanModal(null));

  // 进度滑块与状态联动
  $('plan-progress').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    $('plan-progress-val').textContent = `${val}%`;
    if (val === 100) $('plan-status').value = 'completed';
    else if (val > 0 && $('plan-status').value === 'not_started') $('plan-status').value = 'in_progress';
  });
  $('plan-status').addEventListener('change', (e) => {
    if (e.target.value === 'completed') {
      $('plan-progress').value = 100;
      $('plan-progress-val').textContent = '100%';
    } else if (e.target.value === 'not_started') {
      $('plan-progress').value = 0;
      $('plan-progress-val').textContent = '0%';
    }
  });

  $('plan-form').addEventListener('submit', handlePlanSubmit);

  // 计划表格操作委托
  $('plans-tbody').addEventListener('click', (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const { action, id } = target.dataset;
    if (action === 'detail') openDetailModal(id);
    else if (action === 'comments') openDetailModal(id, 'comments');
    else if (action === 'edit') openPlanModal(allPlans.find((p) => p.id === id));
    else if (action === 'delete') handleDeletePlan(id);
  });

  // 详情弹窗内 Tab
  document.querySelectorAll('.detail-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchDetailTab(btn.dataset.detailTab));
  });

  // 管理员审批按钮（双管理员共同同意机制）
  document.querySelectorAll('[data-review-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!activePlanId) return;
      try {
        await store.castApproval(activePlanId, btn.dataset.reviewAction);
        const msgMap = {
          approved: '已记录您的「同意」决定',
          needs_revision: '已标记为「需修改」',
          withdraw: '已撤回您的审批决定'
        };
        toast(msgMap[btn.dataset.reviewAction] || '审批决定已更新', 'success');
        await refreshAllData();
        const updated = allPlans.find((p) => p.id === activePlanId);
        if (updated) renderDetailHeader(updated);
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });

  // 添加每周进展
  $('log-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activePlanId) return;
    try {
      await store.addProgressLog(activePlanId, {
        week_label: $('log-week').value.trim(),
        log_date: $('log-date').value,
        content: $('log-content').value.trim(),
        next_step: $('log-next').value.trim()
      });
      $('log-content').value = '';
      $('log-next').value = '';
      toast('已添加每周进展记录', 'success');
      await refreshPlanDetails();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // 删除每周进展
  $('logs-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-del-log]');
    if (!btn) return;
    if (!confirm('确定删除这条进展记录吗？')) return;
    try {
      await store.deleteProgressLog(btn.dataset.delLog);
      toast('已删除进展记录', 'success');
      await refreshPlanDetails();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // 上传附件
  $('attachment-file-input').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length || !activePlanId) return;
    for (const file of files) {
      try {
        await store.uploadAttachment(activePlanId, file);
        toast(`已上传：${file.name}`, 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    }
    e.target.value = '';
    await refreshPlanDetails();
  });

  // 下载 / 删除附件
  $('attachments-list').addEventListener('click', async (e) => {
    const dlBtn = e.target.closest('[data-dl-att]');
    if (dlBtn) {
      const att = activeDetails.attachments.find((a) => a.id === dlBtn.dataset.dlAtt);
      if (!att) return;
      try {
        const url = await store.getAttachmentDownloadUrl(att);
        const a = document.createElement('a');
        a.href = url;
        a.download = att.file_name;
        a.target = '_blank';
        document.body.appendChild(a);
        a.click();
        a.remove();
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }

    const delBtn = e.target.closest('[data-del-att]');
    if (delBtn) {
      const att = activeDetails.attachments.find((a) => a.id === delBtn.dataset.delAtt);
      if (!att || !confirm(`确定删除附件「${att.file_name}」吗？`)) return;
      try {
        await store.deleteAttachment(att);
        toast('已删除附件', 'success');
        await refreshPlanDetails();
      } catch (err) {
        toast(err.message, 'error');
      }
    }
  });

  // 发布批注
  $('comment-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const content = $('comment-input').value.trim();
    if (!content || !activePlanId) return;
    try {
      await store.addComment(activePlanId, content);
      $('comment-input').value = '';
      toast('批注已发送', 'success');
      await refreshPlanDetails();
      await refreshAllData();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // 删除批注
  $('comments-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-del-comment]');
    if (!btn) return;
    if (!confirm('确定删除这条批注吗？')) return;
    try {
      await store.deleteComment(btn.dataset.delComment);
      toast('已删除批注', 'success');
      await refreshPlanDetails();
      await refreshAllData();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // 管理员：成员列表操作
  $('members-tbody').addEventListener('click', async (e) => {
    const resetBtn = e.target.closest('[data-member-reset]');
    if (resetBtn) {
      const m = allMembers.find((u) => u.id === resetBtn.dataset.memberReset);
      if (!m) return;
      $('reset-pw-userid').value = m.id;
      $('reset-pw-target-text').textContent = `将为成员「${m.full_name || m.email}」(${m.email}) 设置新的登录密码：`;
      $('reset-pw-input').value = '';
      openModal('reset-pw-modal');
      return;
    }

    const toggleBtn = e.target.closest('[data-member-toggle]');
    if (toggleBtn) {
      const uid = toggleBtn.dataset.memberToggle;
      const nextActive = toggleBtn.dataset.nextActive === 'true';
      const m = allMembers.find((u) => u.id === uid);
      if (!m) return;
      if (!confirm(`确定要${nextActive ? '恢复启用' : '禁用'}账号「${m.full_name || m.email}」吗？`)) return;
      try {
        await store.adminToggleUserActive(uid, nextActive);
        toast(nextActive ? '已恢复该账号权限' : '已禁用该账号', 'success');
        await refreshAllData();
      } catch (err) {
        toast(err.message, 'error');
      }
    }
  });

  // 提交重置密码
  $('reset-pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const uid = $('reset-pw-userid').value;
      const member = allMembers.find((u) => u.id === uid);
      const res = await store.adminResetPassword(uid, $('reset-pw-input').value.trim(), member?.email);
      toast(res?.message || '成员密码已重置', 'success');
      closeModal('reset-pw-modal');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // 关闭弹窗
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });
}

boot();
