// 自动选择数据层：
// 1. 网址带 ?demo=1 时强制进入本地演示模式
// 2. 部署在 Vercel 并配置了 /api/config 时 -> 使用 Vercel 环境变量连接云端 Supabase
// 3. 部署在 GitHub Pages / 静态托管且配置了 cloud-config.js 时 -> 直接连接云端 Supabase
// 4. 否则 -> 自动启用本地演示模式

import { SupabaseStore } from './supabase-store.js';
import { DemoStore } from './demo-store.js';
import { CLOUD_CONFIG } from './cloud-config.js';

export async function initStore() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('demo') === '1') {
    return new DemoStore();
  }

  // 优先尝试 Vercel /api/config
  try {
    const res = await fetch('/api/config', { cache: 'no-store' });
    if (res.ok) {
      const cfg = await res.json();
      if (cfg.configured && cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase) {
        return new SupabaseStore(cfg.supabaseUrl, cfg.supabaseAnonKey, cfg.adminActionsEnabled);
      }
    }
  } catch {
    // 静态托管环境无 /api/config，继续检查静态公开配置
  }

  // GitHub Pages / 静态托管模式：使用公开的 Publishable Key 直连 Supabase
  if (CLOUD_CONFIG?.supabaseUrl && CLOUD_CONFIG?.supabaseAnonKey && window.supabase) {
    return new SupabaseStore(CLOUD_CONFIG.supabaseUrl, CLOUD_CONFIG.supabaseAnonKey, false);
  }

  return new DemoStore();
}
