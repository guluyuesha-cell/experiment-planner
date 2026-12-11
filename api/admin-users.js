// Vercel Serverless Function: 管理员账号管理接口（重置密码 / 启用或禁用成员）
// 仅限已登录且 role = 'admin' 的两位管理员调用

const { createClient } = require('@supabase/supabase-js');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: '仅支持 POST 请求' });
  }

  const rawUrl = (process.env.SUPABASE_URL || '').trim();
  const supabaseUrl = rawUrl.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return res.status(500).json({
      error: '服务端未配置 SUPABASE_SERVICE_ROLE_KEY，请在 Vercel 环境变量中补充后重试。'
    });
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ error: '未提供登录凭证' });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  // 1. 验证调用者身份
  const { data: userData, error: userErr } = await adminClient.auth.getUser(token);
  if (userErr || !userData?.user) {
    return res.status(401).json({ error: '登录凭证无效或已过期，请重新登录' });
  }

  const callerId = userData.user.id;
  const { data: callerProfile, error: profileErr } = await adminClient
    .from('profiles')
    .select('id, role, is_active')
    .eq('id', callerId)
    .single();

  if (profileErr || !callerProfile || callerProfile.role !== 'admin' || !callerProfile.is_active) {
    return res.status(403).json({ error: '权限不足：仅管理员可执行此操作' });
  }

  // 2. 执行管理员操作
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const { action, targetUserId, newPassword, isActive } = body;

  if (!targetUserId) {
    return res.status(400).json({ error: '缺少目标用户 ID' });
  }

  try {
    if (action === 'reset_password') {
      if (!newPassword || String(newPassword).length < 6) {
        return res.status(400).json({ error: '新密码长度至少需要 6 位' });
      }
      const { error } = await adminClient.auth.admin.updateUserById(targetUserId, {
        password: String(newPassword)
      });
      if (error) throw error;
      return res.status(200).json({ ok: true, message: '成员密码已重置' });
    }

    if (action === 'toggle_active') {
      if (targetUserId === callerId) {
        return res.status(400).json({ error: '不能禁用当前正在使用的管理员账号' });
      }
      const activeFlag = Boolean(isActive);

      const { error: dbErr } = await adminClient
        .from('profiles')
        .update({ is_active: activeFlag })
        .eq('id', targetUserId);
      if (dbErr) throw dbErr;

      const { error: authErr } = await adminClient.auth.admin.updateUserById(targetUserId, {
        ban_duration: activeFlag ? 'none' : '876000h'
      });
      if (authErr) throw authErr;

      return res.status(200).json({
        ok: true,
        is_active: activeFlag,
        message: activeFlag ? '已恢复该账号访问权限' : '已禁用该账号'
      });
    }

    return res.status(400).json({ error: '未知操作类型' });
  } catch (err) {
    return res.status(500).json({ error: err.message || '操作失败，请稍后重试' });
  }
};
