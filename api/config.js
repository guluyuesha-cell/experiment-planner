// Vercel Serverless Function: 返回前端所需的公开 Supabase 配置
// 环境变量请在 Vercel Project Settings -> Environment Variables 中配置

module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const rawUrl = (process.env.SUPABASE_URL || '').trim();
  const supabaseUrl = rawUrl.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
  const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || '').trim();

  res.status(200).json({
    configured: Boolean(supabaseUrl && supabaseAnonKey),
    supabaseUrl: supabaseUrl || null,
    supabaseAnonKey: supabaseAnonKey || null,
    adminActionsEnabled: Boolean(supabaseUrl && process.env.SUPABASE_SERVICE_ROLE_KEY)
  });
};
