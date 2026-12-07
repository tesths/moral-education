# 测试报告 · 学生端 Web（文明礼仪监督员）真实浏览器端到端测试

> 本报告记录旧版 `/student` 独立入口的验收。当前教师和监督员共用 `/login`，可用 `pnpm build && node scripts/web-login-verify.mjs` 验收。

- **被测系统**：德育系统 · 学生端 Web（/student）
- **测试类型**：Playwright Headless Chromium 真实浏览器端到端（黑盒为主 + 关键代码核对）
- **测试时间**：2026-12-03 21:20–21:22（Asia/Shanghai）
- **测试环境**：
  - 服务：`http://127.0.0.1:3100`（Node + SQLite，已 seed）
  - 浏览器：`chromium_headless_shell-1234` / chrome-headless-shell（mac-arm64）
  - 脚本：`web-server/scripts/student-e2e-live.mjs`（Node v24.18.0，playwright-core）
  - 视口：iPhone 13（390×664，含安全区）、Pixel 5（393×727）、桌面（1440×900）
- **账号**：
  - 学生（应成功）：`文明礼仪监督员1` / `123456`
  - 教师（学生端应被拒）：`8222088` / `8222088`

## 结论总览

| # | 测试项 | 结果 |
|---|--------|------|
| 1 | 登录页双手机视口（iPhone 13 / Pixel 5）+ PWA 安装引导/图标 | ✅ 通过 |
| 2 | 教师账号在学生端登录 → 被拒（login-error） | ✅ 通过 |
| 3 | 学生登录 → 录入页；年级/班级联动；选项目/分值/理由；提交成功 | ✅ 通过 |
| 4 | 「我的」页展示本人记录 + 撤销有效记录 | ✅ 通过 |
| 5 | 自动退出机制（useIdleLogout，20 分钟阈值） | ✅ 通过（黑盒短窗触发 + 代码核对） |
| 6 | pageerror 收集；桌面 + 手机截图 | ✅ 通过（pageerror 0 条） |

**整体结果：6/6 全部通过，未发现功能缺陷（bug）。** 仅记录 1 项交互提示说明（PWA 引导遮挡，见「附注」，非缺陷）。

---

## 逐项结果与证据

### 1. 登录页双手机视口 + PWA 引导/图标 — ✅ 通过

在两台手机视口分别以 `?pwa=1` 强制展示安装引导后加载 `/student/login`：

| 项目 | iPhone 13 | Pixel 5 |
|------|-----------|---------|
| 页面标题 | 德育监督 · 学生端登录 | 同左 |
| 视口 | 390×664 | 393×727 |
| 品牌 logo(.stu-login__logo / icon-192) | 存在 | 存在 |
| 账号/密码/登录按钮 | 均存在 | 均存在 |
| PWA 安装引导横幅 `.pwa-install` | 存在（iOS 版：Safari 分享→添加到主屏幕） | 存在（Android/Chrome 版：菜单→安装应用） |
| `<link rel=manifest>` | /manifest.webmanifest | 同左 |
| apple-touch-icon | /icons/apple-touch-icon-180.png | 同左 |

- manifest 实测可达：`fetch('/manifest.webmanifest')` → `ok:true`，`name=德育管理系统`，`icons=12`，`display=standalone`。
- 截图：`01-login-iphone.png`、`01-login-pixel.png`

### 2. 教师账号在学生端被拒 — ✅ 通过

在 `/student/login` 输入教师账号 `8222088`/`8222088` 提交后：
- `[data-testid="login-error"]` 出现错误文案：**「本入口仅限文明礼仪监督员账号登录」**
- 仍停留在 `/student/login`（未跳转），符合预期。
- 截图：`02-teacher-rejected.png`

### 3. 学生登录 → 录入 → 提交 — ✅ 通过

- 学生登录成功，跳转 `/student/record`，localStorage 存在 `deyu_token`。
- **年级/班级联动**：年级下拉 2 个年级；年级 0 对应班级 `[1,2,3,4,5]`，年级 1 对应班级 `[6,...,11]`，切换年级后班级选项随之变化（`classListChanged:true`），联动正常；班级默认选中第一个。
- **选项目**：扣分类型下规则模板 10 项，选择首项「四子教育（1分）」。
- **选分值档**：分值按钮 4 档（0.5/1/1.5/2），选择 0.5，底部实时汇总「已选 1 项 · 合计 -0.5 分」。
- **填理由**：输入「E2E真实浏览器测试-扣分理由」。
- **提交成功**：点击提交后出现绿色 toast「已提交 1 条扣分」，表单重置为空白一行。
- 截图：`03-record-page.png`、`04-record-filled.png`、`05-record-submitted.png`

### 4. 「我的」页展示记录 + 撤销 — ✅ 通过

- `/student/mine` 展示本人记录 .mine-row 列表（rowCount=1，非空态）。
- 存在未作废记录对应撤销按钮（首条 `data-testid="void-5"`）。
- 点击撤销后：`void-5` 按钮消失（`stillHasBtn=0`）、行内出现「已作废」徽标（`.mine-row__void` count=1）、底部绿色 toast「已撤销」，行样式置灰（is-void）。
- 截图：`06-mine.png`、`07-mine-voided.png`

### 5. 自动退出机制（useIdleLogout）— ✅ 通过

- **代码核对** `app/composables/useIdleLogout.ts`：
  - `DEFAULT_LIMIT_MS = 20 * 60 * 1000`（默认 20 分钟），`DEFAULT_TICK_MS = 15 * 1000`（15s 巡检）。
  - 监听 mousedown/mousemove/touchstart/keydown/scroll/wheel 刷新活动时间（mousemove/scroll 做 2s 节流）；`visibilitychange` 回前台先按真实流逝时间判超时再重置；超时调用 `logout(redirect)` 且清理定时器与监听。
  - 在 `app/layouts/student.vue` 引入并调用，`redirect='/student/login'`，且支持 `?idleSec=NN` 覆盖窗口（仅用于验收/自测）。
- **黑盒触发**：登录后访问 `/student/record?idleSec=3`（3 秒窗口、tick≈1s），期间不产生任何活动 → 约数秒后自动跳转 `/student/login`。
  - 触发前 token 存在（`tokenBeforeIdle:true`）→ 触发后 token 已清除（`tokenAfterIdle:false`），`redirectedToLogin:true`。
- 说明：默认 20 分钟无法在自动化中等候，故采用「短窗覆盖参数真实触发 + 源码核对 20 分钟阈值」双重验证，机制有效。
- 截图：`08-idle-logout.png`

### 6. pageerror 收集 + 桌面/手机截图 — ✅ 通过

- 全流程（2 视口登录 + 教师拒登 + 学生录入/提交/撤销/退出 + 桌面）累计 **pageerror = 0 条**。
- 桌面 1440×900：登录页 + 录入页正常渲染（录入页切为双栏布局）。
- 截图：`09-desktop-login.png`、`10-desktop-record.png`；完整 JSON：`docs/screenshots/student-live/result.json`

---

## 附注（非缺陷说明）

1. **PWA 安装引导遮挡底部按钮**：在手机视口首次加载 `/student` 页面约 1.2s 后，底部弹出 PWA 安装引导面板（`.pwa-install`），在 iPhone 视口下会遮挡录入页底部的提交按钮区域。这是产品既有的安装引导交互（可点「以后再说」/× 关闭），并非功能缺陷；自动化测试通过先关闭该面板再点击提交以完成用例。**若面向真实用户体验，建议**：录入/操作页（非首页）可考虑限制该引导的展示频次或延后弹出，避免遮挡操作按钮。此为体验优化建议，不影响功能通过。

2. 录入页标题下 `本周提交/本周加分/本周扣分` 统计卡片在撤销后归零（因该记录已作废不再计入本周有效统计），属正常业务口径。

## 测试资产

- 脚本：`web-server/scripts/student-e2e-live.mjs`
- 结果 JSON：`web-server/docs/screenshots/student-live/result.json`
- 截图目录：`web-server/docs/screenshots/student-live/`（01–10 共 10 张 + result.json）

## 复现命令

```bash
cd "/Users/tesths/Desktop/测试/德育系统/web-server"
PWA_BASE=http://127.0.0.1:3100 node scripts/student-e2e-live.mjs
```
