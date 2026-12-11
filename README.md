# 科研实验计划管理系统（Vercel + Supabase 免费云端版）

一个专为科研课题组设计的网页版实验计划管理系统，支持外网访问、数据库级严格权限隔离与附件存储。

## 核心权限设计

- **访问权限**：全员可注册登录。
- **普通成员**：**仅能查看、编辑、删除自己填写的实验计划、每周进展与附件**，完全看不到他人的内容（由 Supabase PostgreSQL 行级安全策略 `RLS` 与存储桶 `Storage RLS` 在底层强制隔离，无法绕过）。
- **两位预设管理员**：可查看团队**所有成员**的实验计划、每周进展与附件，并进行**审核（通过/需修改）**、**批注点评**、**按成员/状态/时间筛选统计**、**导出 Excel/CSV/打印 PDF** 以及**成员账号管理（重置密码、禁用/恢复账号）**。

---

## 一、本地立即预览（无需安装 Node.js 或数据库）

项目内置了完整的**本地演示模式**（含 2 个管理员账号和 2 个普通成员账号及示例实验计划），在终端运行：

```bash
cd /Users/jieyan/Desktop/Fundings/screen/experiment-planner
python3 -m http.server 8080 --directory public
```

然后在浏览器打开：`http://localhost:8080`
点击登录页下方的**演示账号按钮**，即可分别体验「管理员 1 / 管理员 2」的全员视图与「张三 / 李四」的个人隔离视图。

---

## 二、5 分钟免费部署到云端（Supabase + Vercel）

### 第 1 步：创建 Supabase 数据库与附件存储
1. 访问 [https://supabase.com](https://supabase.com) 注册/登录，点击 **New Project** 创建一个免费项目（Region 建议选 `Singapore` 或 `Tokyo`）。
2. 进入项目后，点击左侧 **SQL Editor** -> **New query**。
3. 打开本项目中的 `supabase/schema.sql`，**先修改第 19~20 行的两位管理员邮箱为您实际的邮箱地址**：
   ```sql
   insert into public.admin_whitelist (email, note) values
     ('你的管理员1邮箱@example.com', '管理员 1'),
     ('你的管理员2邮箱@example.com', '管理员 2')
   on conflict (email) do nothing;
   ```
4. 将整个 `schema.sql` 粘贴进 SQL Editor，点击 **Run** 执行（看到 `Success` 即完成建表、RLS 隔离策略和 `experiment-files` 附件存储桶初始化）。
5. **可选（推荐）**：如果希望团队成员注册后**无需邮箱验证即可直接登录**，进入左侧 **Authentication** -> **Providers** -> **Email**，关闭 **Confirm email** 并点击 Save。
6. 进入左侧 **Project Settings** -> **API**，复制保存以下 3 个值：
   - `Project URL`（对应 `SUPABASE_URL`）
   - `anon public` key（对应 `SUPABASE_ANON_KEY`）
   - `service_role` key（对应 `SUPABASE_SERVICE_ROLE_KEY`，用于管理员重置成员密码与禁用账号，仅保存在服务端，绝不暴露给前端）

### 第 2 步：部署网页到 Vercel
1. 将 `experiment-planner` 文件夹推送到您的 GitHub 仓库（私有仓库也可以）。
2. 访问 [https://vercel.com](https://vercel.com) 使用 GitHub 登录，点击 **Add New...** -> **Project**，导入刚才的仓库。
3. 在部署配置页面的 **Environment Variables** 中添加以下 3 个环境变量：
   - `SUPABASE_URL` = 您的 Project URL
   - `SUPABASE_ANON_KEY` = 您的 anon public key
   - `SUPABASE_SERVICE_ROLE_KEY` = 您的 service_role key
4. 点击 **Deploy**，约 30 秒后即可获得外网访问网址（`https://你的项目名.vercel.app`）。

### 第 3 步：两位管理员注册生效
- 两位管理员打开部署好的网址，点击**成员注册**，使用第 1 步中写入 `admin_whitelist` 的两个邮箱完成注册，系统会自动将这两位识别为**管理员**；
- 其他团队成员使用各自邮箱注册，系统会自动分配为**普通成员**，只能看到自己填写的内容。

> **日后如需更换管理员邮箱**：在 Supabase SQL Editor 中更新 `admin_whitelist` 表和 `profiles` 表的 `role` 字段即可。

---

## 目录结构

```text
experiment-planner/
├── api/
│   ├── config.js            # Vercel 服务端接口：下发公开 Supabase 配置
│   └── admin-users.js       # Vercel 服务端接口：管理员重置密码/禁用账号
├── public/
│   ├── index.html           # 主页面
│   ├── css/styles.css       # 响应式与打印样式
│   └── js/
│       ├── app.js           # 前端交互逻辑、筛选统计、导出 Excel/CSV
│       ├── store.js         # 自动切换云端 Supabase / 本地演示模式
│       ├── supabase-store.js# 云端 Supabase 读写与附件上传
│       └── demo-store.js    # 本地演示数据层
├── supabase/
│   └── schema.sql           # 数据库建表、触发器、RLS 与存储桶权限脚本
├── package.json
├── vercel.json
└── .env.example
```
