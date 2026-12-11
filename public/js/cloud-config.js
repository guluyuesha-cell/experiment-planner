// 公开的 Supabase 连接配置（仅包含公开 URL 与 Publishable/Anon Key，绝不包含 Secret Key）
// 数据隔离完全由 Supabase PostgreSQL RLS 与 Storage RLS 强制保障
export const CLOUD_CONFIG = {
  supabaseUrl: 'https://preqtvkqhbpnhuxrdwrh.supabase.co',
  supabaseAnonKey: 'sb_publishable_XHnoIQ-5VNGefWHNjnk2Lw_H1UlKHkL'
};
