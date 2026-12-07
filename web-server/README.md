# 德育管理系统

以**学校管理班级**为核心的德育（纪律/卫生/行为规范）评分管理系统。学生日常检查录入扣分/加分，班主任查看本班、年级主任统筹加减分，系统按周/月汇总排名。

> **技术栈**：Nuxt 4 + Nuxt UI v4（全栈一体，Nitro server 路由）+ SQLite（Node 内置 `node:sqlite`）
> **测试**：Vitest（unit / nuxt 组件 / e2e 三层），覆盖率 90%+

## 功能
- **六级角色权限**（前端菜单 + 路由守卫 + 接口三重隔离）：
  - 超级管理员（admin）：看数据、查记录、年级组统计 + 后台管理（用户/年级/班级/扣分项、作废记录）；**不录入加减分**
  - 校长（principal）：**工作台 + 记录查询 + 周/月统计**（看年级组排名）；不录入加减分
  - 德育主任（moral_director）：查看记录与年级组统计，可给**任意年级/班级**录入加减分
  - 年级主任（grade_director）：只关注本年级，**逐班独立**加/扣分，查看本年级数据与统计
  - 班主任（head_teacher）：只读查看本班记录与统计，查询默认「本周」
  - 文明礼仪监督员（student）：可检查**任意年级/班级**，录入加减分并撤销自己的记录；不做统计
- **多身份（一人多角色）**：一个老师可同时拥有多个身份（如班主任 + 德育主任 + 年级主任），每个身份单独绑定年级/班级，顶部可随时切换；菜单、工作台、权限与录入范围按当前身份生效。详见 `docs/多身份设计.md`
- **可配置扣分项模板**：名称、类型（加分/扣分）、默认分值、分类，可停用；没有合适项时可**自定义项目名**
- **扣分/加分日期**：所有录入均带日期，默认当天，可补录历史日期（不允许未来）
- **逐班加减分**：年级主任页面直接展示本年级所有班级，每班单独设置加/扣、项目、分值、理由；未填写分值的班级跳过，不再整年级统一记分
- **扣分理由可追溯**：理由里可写明是哪个学生，因此暂不需要学生管理模块，重点放在班级整体管理
- **所有加减分可撤销/作废**：录入人可在评分录入页、整年级加减分页、记录查询页撤销本人提交的任意有效记录；超级管理员可在记录查询页作废任意记录。记录查询支持按日期/年级/班级筛选与「加载更多」，历史记录也能撤销。
- **周/月统计**：自然周（周一~周日）、自然月；按**年级组**分组、组内按净分排名（不再全校混合排名）
- **批量导入**（后台「批量导入」tab）：从 Excel 粘贴表格，批量导入年级/班级与老师账号+多身份，导入前预览校验、错误行跳过。格式见 `docs/批量导入设计.md`
- **后台维护**：用户/年级/班级/扣分项模板；学生模块暂不开放

## 目录结构
```
德育管理/
├── app/                    前端（Nuxt UI）
│   ├── pages/              登录/工作台/评分录入/整年级加减分/记录/统计/后台 页面
│   ├── layouts/default.vue 顶部导航布局
│   ├── composables/        useAuth（登录态）、useAuthUtils（纯逻辑）
│   ├── middleware/         路由守卫
│   └── assets/css/         Tailwind + Nuxt UI
├── server/                 后端（Nitro server 路由）
│   ├── api/                 REST 端点（auth/admin/records/stats）
│   └── utils/               db / jwt / password / access / stats / session
├── test/
│   ├── unit/               纯逻辑单元测试（区间计算/权限/JWT/密码）
│   ├── nuxt/               组件与 composable 测试
│   └── e2e/                对构建后 server 的完整 API 流程测试
├── data/deyu.db            SQLite 数据库（自动生成）
├── nuxt.config.ts / vitest.config.ts / package.json
└── docs/                   需求文档、开发计划
```

## 启动开发
```bash
cd web-server
pnpm install                          # Node ≥ 20（见 .nvmrc / engines）
cp .dev.vars.example .dev.vars         # 可选：不建则默认用本地 SQLite
pnpm dev                               # 开发模式 http://localhost:3000
```
生产构建（Node 版，可离线跑）：
```bash
pnpm build
env -u DATABASE_URL node .output/server/index.mjs   # 默认 3000，可 PORT=3100 node ...；用本地 SQLite
```
首次启动自动建表并写入演示数据（`data/deyu.db`）。连远端 Neon/Postgres 时在 `.dev.vars` 填 `DATABASE_URL`。

> 🚚 换电脑 / 新机器从零搭建，见 [`../docs/换机迁移与交接指南.md`](../docs/换机迁移与交接指南.md)。

## 📱 教师端 PWA（添加到主屏幕）

本项目已内置 **PWA** 能力：老师在手机浏览器（iOS Safari / 安卓 Chrome）打开网址 →「添加到主屏幕」，桌面即出现「德育教师端」图标，像 App 一样全屏打开、**改网页即自动更新**，iOS 与安卓同一套、同一网址，无需上架商店 / UDID / 签名。

- **安装与分发图文指引**（可直接转发给老师）：见 [`docs/教师端PWA安装与分发说明.md`](docs/教师端PWA安装与分发说明.md)
- **实现**：`public/manifest.webmanifest`、`public/sw.js`（接口不缓存、页面网络优先+离线兜底）、`public/icons/*`（全套 + maskable + apple-touch-icon）、`app/plugins/pwa.client.ts`（注册 SW）、`app/components/InstallPrompt.vue`（安装引导条）
- **自动化验证**：`node scripts/pwa-verify.mjs`（Playwright 模拟 iPhone/安卓，校验可安装、SW、离线；截图落在 `docs/pwa-screenshots/`）
- **前置要求**：线上需 **HTTPS 域名**（PWA 强制安全上下文），部署方式与下方「线上部署」一致，无需额外步骤
- 想让老师强制看到安装指引：发 `https://你的域名/login?pwa=1`（`?pwa=ios` / `?pwa=android` 指定指引）

## 🧑‍🎓 学生端（文明礼仪监督员）

同一网站下的独立入口 `/student`，**仅限 student 角色登录**（老师账号进不来，反之学生也进不了教师端），登录后**空闲 20 分钟自动退出**。页面与交互对照安卓学生端（`android-app`）复刻：底部「录入 / 我的」两个 Tab，手机优先布局，也可「添加到主屏幕」。

- **使用与安装说明**：[`docs/学生端使用与安装说明.md`](docs/学生端使用与安装说明.md)
- **实现**：`app/pages/student/*`（login/record/mine）、`app/layouts/student.vue`、`app/composables/useIdleLogout.ts`（20 分钟空闲退出）、`server/api/auth/login.post.ts`（`portal=student` 角色白名单）
- **自动化验证**：`node scripts/student-verify.mjs`
- 学生端网址：`https://你的域名/student`

## 线上部署（Cloudflare Workers + Neon）
```bash
pnpm deploy          # = pnpm build:cf && wrangler deploy
```
- 线上地址：https://deyu-stage.dididigu.com （Worker: deyu-management）
- Secrets：`DATABASE_URL`、`NUXT_JWT_SECRET` 在 Cloudflare Worker 中配置，不在仓库里
- 数据库迁移由服务启动时自动执行（含 `user_roles` 多身份表），无需手工改库
- 注意：不要用旧版 `cf deploy`（会复用缓存的旧 bundle 导致线上不更新）

## 测试与覆盖率
```bash
pnpm test              # 全部测试（unit + nuxt + e2e）
pnpm test:unit         # 仅单元
pnpm test:nuxt         # 仅组件/composable
pnpm test:e2e          # 仅 E2E（会构建应用，较慢）
pnpm test:coverage     # 覆盖率报告（阈值：行/函数/语句/分支均 ≥ 90%）
```
当前：**144 个测试全部通过**（单元 / 组件 / E2E 三层）；覆盖率：语句 99%+ / 分支 96%+ / 函数 100% / 行 100%。
API 端点由 E2E 做功能验证（独立构建进程，v8 不跨进程收集，故不计入行覆盖率）。

## 演示账号
| 角色 | 账号 | 密码 |
|------|------|------|
| 超级管理员 | admin | admin123 |
| 校长 | principal | 123456 |
| 德育主任 | moral | 123456 |
| 年级主任（一年级） | g1 | 123456 |
| 文明礼仪监督员（一年级1班） | s1001 | 123456 |

> 年级主任 g1~g6 依次对应 一年级~六年级。

## 数据备份
复制 `data/deyu.db`（及相关 `-wal/-shm`）即可；恢复时覆盖并重启。

## 权限矩阵
| 操作 | 超管 | 校长 | 德育主任 | 年级主任 | 班主任 | 监督员 |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| 录入评分记录 | ✗ | ✗ | ✓(任意班级) | ✓(本年级逐班) | ✗ | ✓(任意班级) |
| 撤销/作废记录 | ✓(任意) | ✗ | ✓(本人) | ✓(本人) | ✗ | ✓(本人) |
| 查看记录 | ✓ | ✓ | ✓ | ✓(本年级) | ✓(本班) | ✓(所有班级/所有角色) |
| 查看统计 | ✓(年级组) | ✓(年级组) | ✓(年级组) | ✓(本年级) | ✓(本班) | ✗ |
| 后台管理 | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |

> 说明：管理员只看数据不录分；校长保留工作台 + 记录查询 + 统计，但不录入；德育主任与文明礼仪监督员可给任意年级/班级加减分，年级主任仅限本年级；监督员记录查询可见全部提交，工作台「我提交的」仅本人；学生管理暂不开放，学生信息写在扣分理由里。

## 版本
V5（界面优化与角色收敛）：评分录入改为先选年级、再选班级，项目/分值/理由同行、日期常驻、控件紧凑，**所有角色均为单条录入**；一次多条理由的需求落在**整年级加减分页**：年级主任逐班配置，每个班级下「项目 + 分值 + 理由」同一行，并可「添加一项」给同一个班记多条；记录查询同样先选年级再选班级，监督员可查看所有班级/所有角色的提交；班主任工作台压缩为本班分数概览与本周扣分明细；德育主任可给任意年级/班级加减分（含整年级逐班页），年级主任锁定本年级，校长与超管不录入；分值列统一居中。V6（撤销能力补全）：取消录入页「最近 5 条」限制，记录查询页新增撤销/作废列，录入人可撤本人任意历史记录、超管可作废任意记录，列表支持加载更多。详见 `docs/需求文档.md` V2~V6 增量章节。
