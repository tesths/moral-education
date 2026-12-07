# 德育系统（DeYu · 学生德育评分管理）

以「学校管理班级」为核心的德育（纪律 / 卫生 / 行为规范）评分管理系统。学生日常检查录入扣分 / 加分，班主任查看本班、年级主任统筹加减分，系统按周 / 月汇总排名。

本仓库提供网页端和 Android 学生客户端，两端共用认证与评分 API。

| 端 | 目录 | 技术栈 | 入口 |
|---|---|---|---|
| 网页端 · 教师与监督员 | [`web-server/`](web-server/README.md) | Nuxt 4 + Nuxt UI v4 + Nitro（全栈） + SQLite / Neon | 统一从 `/login` 登录，系统按账号身份打开对应页面 |
| 学生端 · 安卓 | [`android-app/`](android-app/README.md) | NSH（Native Shell）+ TSX | Android APK |

---

## 快速开始

> 🚚 **换电脑 / 新同事接手？先看 [`docs/换机迁移与交接指南.md`](docs/换机迁移与交接指南.md)**（从零安装、验证清单、常见问题一应俱全）。

### Web（统一登录与共享 API）
```bash
cd web-server
pnpm install
pnpm dev                       # 开发：http://localhost:3000
# 生产构建（Node 版）
pnpm build && node .output/server/index.mjs   # 默认 3000，可 PORT=3100 node ...
```
首次启动自动建表并写入本地演示数据。教师和监督员都从 `/login` 进入，监督员也可使用 Android 客户端。

### Android（学生端 · 安卓）
```bash
cd android-app
export PATH="$HOME/.local/bin:$PATH"
nsh check && nsh build && nsh test       # 类型 / 打包 / 无头集成测试
nsh package App.tsx --target android     # 打 APK → .nsh/out/德育监督.apk
```

---

## 测试

| 范围 | 命令 | 最近结果 |
|---|---|---|
| Web 全量（unit + nuxt + e2e） | `cd web-server && pnpm test` | 179 / 179 通过 |
| Android 无头集成 | `cd android-app && nsh test` | 19 / 19 通过 |
| 教师端真实浏览器 E2E | 见 `docs/03-测试报告/` | 见测试报告 |
| Web 统一登录浏览器验收 | `cd web-server && pnpm build && node scripts/web-login-verify.mjs` | 使用临时演示库，需安装 Chromium |
| Android 构建 / APK | `nsh check && nsh build && nsh package` | 见测试报告 |

---

## 文档地图（按文件夹分类）

所有说明文档集中在 [`docs/`](docs/README.md)，按主题分类：

```
docs/
├── README.md                 # 文档总索引（从这里进）
├── 01-需求与设计/             # 需求文档、多身份设计、批量导入设计、学生端改造评估
├── 02-部署与运维/             # Cloudflare+Neon 部署、香港 VPS 加速、JWT 密钥说明
├── 03-测试报告/               # 各端测试报告、代码复审整改报告
├── 04-使用说明/               # 教师端 PWA 安装、学生端安装与使用
└── 05-参考资料与数据/         # 岗位表、工号表等 Excel 资料
```

各子项目另有自己的 `docs/`：
- `web-server/docs/` —— Web 端原始设计 / 部署历史文档与截图（由根 `docs/` 索引引用）
- `android-app/docs/` —— 安卓端设计、调研、测试与截图

---

## 目录结构

```
德育系统/
├── README.md                  # 本文件：项目总入口
├── docs/                      # 分类文档中心（见上）
├── web-server/                # Nuxt 全栈（网页端 + Android 共用 API）
├── android-app/               # NSH/TSX 安卓学生端
└── .agents/ .claude/          # 本地 agent 技能配置
```

---

## 已知问题 / 维护提醒

- 部署前务必配置 `NUXT_JWT_SECRET`，勿用默认密钥（见 [`docs/02-部署与运维/JWT密钥说明.md`](docs/02-部署与运维/JWT密钥说明.md)）。
- 《2026-12-02 Code-Review 整改报告》为历史记录，详见 [`docs/03-测试报告/2026-12-02-Code-Review整改报告.md`](docs/03-测试报告/2026-12-02-Code-Review整改报告.md)。
