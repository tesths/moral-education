# 文档中心 · 索引

> 维护记录见 [代码维护与整理说明.md](代码维护与整理说明.md)。
> 🚚 **换电脑 / 新同事接手 → 请看 [换机迁移与交接指南.md](换机迁移与交接指南.md)**。
> 🖼️ **关于截图**：文档里提到的 `docs/screenshots/`、`docs/pwa-screenshots/`、`android-app/docs/v*.png` 等运行截图，因含真实学校数据，**未随公开仓库分发**；在本地运行对应 `scripts/*-e2e-live.mjs` / `nsh` 命令即可重新生成。仓库仅保留不含个人信息的图标资源。

> 本目录按主题分类归档德育系统的全部说明文档。各条目大多**链接到子项目内原始文件**（`web-server/docs/`、`android-app/docs/`），避免重复维护同一份内容。

## 01 · 需求与设计
| 文档 | 说明 | 位置 |
|---|---|---|
| 需求文档 | 系统定位、角色、功能演进 V1~V6 | [web-server/docs/需求文档.md](../web-server/docs/需求文档.md) |
| 多身份设计 | 一人多角色（班主任+德育主任+年级主任）契约 | [web-server/docs/多身份设计.md](../web-server/docs/多身份设计.md) |
| 批量导入设计 | 后台粘贴 Excel 表格批量导入 | [web-server/docs/批量导入设计.md](../web-server/docs/批量导入设计.md) |
| 学生端改造评估 | 学生端 `/student` 改造决策记录（已实施） | [web-server/docs/学生端改造评估.md](../web-server/docs/学生端改造评估.md) |
| 安卓客户端实现方案调研 | 安卓端技术选型与方案 | [android-app/docs/安卓客户端-实现方案调研.md](../android-app/docs/安卓客户端-实现方案调研.md) |
| 开发计划（V1，历史作废） | 早期计划，仅供追溯 | [web-server/docs/开发计划.md](../web-server/docs/开发计划.md) |

## 02 · 部署与运维
| 文档 | 说明 | 位置 |
|---|---|---|
| 部署方案 Cloudflare+Neon | 线上直连部署（Workers + Neon） | [web-server/docs/部署方案-Cloudflare-Neon.md](../web-server/docs/部署方案-Cloudflare-Neon.md) |
| 香港 VPS 入口反代 | 大陆访问加速：VPS 反代回 CF | [web-server/docs/香港VPS入口反代-部署手册.md](../web-server/docs/香港VPS入口反代-部署手册.md) |
| 香港 VPS 跳板加速（通用） | 可复用加速方案 | [web-server/docs/香港VPS跳板加速-通用方案.md](../web-server/docs/香港VPS跳板加速-通用方案.md) |
| 大陆访问速度优化 | 优化记录 | [web-server/docs/大陆访问速度优化.md](../web-server/docs/大陆访问速度优化.md) |
| 大陆访问加速论证（第二轮） | 方案论证 | [web-server/docs/大陆访问加速-方案论证-第二轮.md](../web-server/docs/大陆访问加速-方案论证-第二轮.md) |
| **JWT 密钥说明** | 部署必读：严禁默认密钥 | [JWT密钥说明.md](02-部署与运维/JWT密钥说明.md) |
| **GitHub Actions 自动打包 APK** | CI 自动出安卓包 + Web CI 门禁 | [GitHub-Actions自动打包APK.md](02-部署与运维/GitHub-Actions自动打包APK.md) |

## 03 · 测试报告
| 文档 | 说明 | 位置 |
|---|---|---|
| **最终轮全端验收总报告** | 三端总览结论（先看这个） | [最终轮全端验收总报告.md](03-测试报告/最终轮全端验收总报告.md) |
| 网页端/教师端 真实浏览器测试报告 | 本轮最后测试 | [测试报告-网页教师端-真实浏览器.md](../web-server/docs/测试报告-网页教师端-真实浏览器.md) |
| 学生端 Web 真实浏览器测试报告 | 本轮最后测试 | [测试报告-学生端Web-真实浏览器.md](../web-server/docs/测试报告-学生端Web-真实浏览器.md) |
| 安卓端 最终轮测试报告 | 本轮最后测试 | [android-app/docs/测试报告-安卓端-最终轮.md](../android-app/docs/测试报告-安卓端-最终轮.md) |
| 安卓测试报告（历史·真机） | Android API35 模拟器验证 | [android-app/docs/安卓测试报告.md](../android-app/docs/安卓测试报告.md) |
| Code-Review 整改报告 | 2026-12-02 代码复审与遗留项 | [2026-12-02-Code-Review整改报告.md](03-测试报告/2026-12-02-Code-Review整改报告.md) |

## 04 · 使用说明
| 文档 | 说明 | 位置 |
|---|---|---|
| 教师端 PWA 安装与分发 | 老师手机添加到主屏图文指引 | [web-server/docs/教师端PWA安装与分发说明.md](../web-server/docs/教师端PWA安装与分发说明.md) |
| 学生端使用与安装 | 文明礼仪监督员使用说明 | [web-server/docs/学生端使用与安装说明.md](../web-server/docs/学生端使用与安装说明.md) |

> **如何复跑这些真实浏览器测试**（需先起本地服务 `:3100`）：
> ```bash
> cd web-server
> env -u DATABASE_URL PORT=3100 node .output/server/index.mjs &   # 本地 SQLite 构建
> node scripts/teacher-e2e-live.mjs      # 教师端 E2E（截图 → docs/screenshots/teacher-live/）
> node scripts/student-e2e-live.mjs      # 学生端 Web E2E（截图 → docs/screenshots/student-live/）
> ```

## 05 · 参考资料与数据
| 文件 | 说明 |
|---|---|
| [2026班级管理岗位8月.xlsx](05-参考资料与数据/2026班级管理岗位8月.xlsx) | 班级 / 岗位导入参考表 |
| [工号.xlsx](05-参考资料与数据/工号.xlsx) | 教师工号导入参考表 |

---
> 新增文档请归入对应分类目录；子项目内部与代码强相关的原始文档保留在 `web-server/docs/`、`android-app/docs/`，在本索引登记即可。
