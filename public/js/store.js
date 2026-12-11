// 自动选择数据层：
// - 部署在 Vercel 并配置了 Supabase 环境变量时 -> 自动连接云端 SupabaseStore
// - 本地预览或尚未配置环境变量时 -> 自动启用 DemoStore 以便直接体验

import { SupabaseStore } from './supabase-store.js';
import { DemoStore } from './demo-store.js';

export async function initStore() {
  try {
    const res = await fetch('/api/config', { cache: 'no-store' });
    if (res.ok) {
      const cfg = await res.json();
      if (cfg.configured && cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase) {
        return new SupabaseStore(cfg.supabaseUrl, cfg.supabaseAnonKey, cfg.adminActionsEnabled);
      }
    }
  } catch {
    // 本地静态预览环境没有 /api/config，自动回退到本地演示模式
  }
  return new DemoStore();
}
