# 德育监督 · Android 客户端（NSH / TSX）

文明礼仪监督员（学生）专用的移动打分客户端。用 **NSH（Native Shell）** 以 **TSX** 编写，
一套代码原生渲染到 **Android**（也可出 web / iOS），对接 `德育管理` 后端的 REST API。

> 前端方案说明见 `../docs/安卓客户端-实现方案调研.md`；设计规范见 `DESIGN.md`。

## 已实现（MVP）
- 监督员账号密码登录（JWT），默认连接香港入口 `https://deyu-stage.dididigu.com`，可手动配置其他服务器
- 连接失败时显示错误，可手动重试。升级后，曾自动切换到旧备用域名的设备会恢复使用香港入口
- 录入评分：选年级 → 选班级（联动）→ 日期（默认今天，禁未来）→ 加/扣分 → 项目（模板或自定义）+ 分值（默认值可改）+ 理由；「添加一项」支持同班多条；底部常驻提交
- 提交后保留年级/班级/日期，便于连续录入
- 我的：本人提交记录列表，可撤销本人有效记录，可退出
- **文明礼仪监督员管理员（supervisor_manager）只读视图**：同一登录页登录；登录后底部 Tab 变为「记录查询」「统计」，只能看不能改

## 目录
```
deyu-android/
├── App.tsx              根组件：登录态门 + 底部 Tab（录入/我的）+ Toast
├── src/
│   ├── api.ts           REST 客户端（登录/年级/班级/扣分项/记录/撤销）
│   ├── store.ts         登录态 + Toast 的响应式状态
│   ├── ui/kit.tsx       自建 styled 组件（Btn/Card/Field/Chip…）
│   └── pages/           Login / Record / Mine / AdminRecords / AdminStats
├── App.test.tsx         无头集成测试（stub 网络，验证登录→提交→撤销）
├── DESIGN.md            设计令牌 + 组件层 + 动效清单
└── nsh.json             应用元数据 + 网络能力声明
```

## 开发与验证

```bash
export PATH="$HOME/.local/bin:$PATH"

nsh check                 # 类型检查（唯一类型检查）
nsh build                 # 打包检查（class 等只在 build 报的错）
nsh test                  # 无头集成测试（App.test.tsx）

# 浏览器内预览（无需 Android SDK），同一套 TSX
nsh run App.tsx --target web --port 8790
# 打开 http://127.0.0.1:8790/  演示账号 s1001 / 123456
```

> 浏览器预览会调用线上后端；因浏览器有 CORS 限制，可先用本地 CORS 反代
> （`node /tmp/corsproxy.mjs` 指向线上），在「服务器设置」里填 `http://127.0.0.1:8795`。
> **Android App 用原生 HttpURLConnection，无 CORS 限制，可直连线上后端。**

## 打 Android APK（工具链已装好，隔离在 ~/deyu-toolchain）

JDK17 + Android SDK（platform-tools / platforms;android-35 / build-tools;35.0.0）
已装在 **`~/deyu-toolchain/`**，与系统 Java 隔离，不污染环境。用前 source 一下环境：

```bash
export http_proxy=http://127.0.0.1:21081 https_proxy=http://127.0.0.1:21081  # 仅下载时需要
source ./env-android.sh        # 设置 JAVA_HOME / ANDROID_HOME / PATH

# 打 APK（无需模拟器，纯构建）
nsh package App.tsx --target android
# → .nsh/out/德育监督.apk  （arm64-v8a + armeabi-v7a，targetSdk 35，debug 签名）
```

**已实测**：APK 产出成功，`apksigner verify` 通过、`zipalign` 对齐通过（可安装）。

上真机 / 模拟器跑：
```bash
# 真机：USB 连接、开 USB 调试，然后
"$ANDROID_HOME/platform-tools/adb" devices
nsh run App.tsx --target android --device <serial>    # 热更新安装
# 或直接装 APK：adb install -r .nsh/out/德育监督.apk

# 模拟器：需额外安装 emulator 包 + 一个系统镜像并建 AVD（约 1~2GB 下载）
# 本机为无界面的 Mac mini，模拟器体验有限，建议用真机或直接分发 APK。
```

发布签名（应用市场/正式分发）：`nsh package App.tsx --target android --keystore <release.keystore>`。

## CI 自动打包（GitHub Actions）
仓库已内置工作流 `.github/workflows/android-apk.yml`：推送到 GitHub 后在 Actions 页面手动 Run（或 push 到 main 改到 `android-app/` 时）自动在 `ubuntu-latest` 上 `nsh check/build/test` + 打 APK，产物在 Artifacts 下载。
详见 [`../docs/02-部署与运维/GitHub-Actions自动打包APK.md`](../docs/02-部署与运维/GitHub-Actions自动打包APK.md)。

## 演示账号
| 角色 | 账号 | 密码 |
|---|---|---|
| 文明礼仪监督员 | s1001 | 123456 |

（文明礼仪监督员管理员账号在网页后台「学生账号 → 账号类型：文明礼仪监督员管理员」创建。）

## 文明礼仪监督员管理员（supervisor_manager · 只读，v10）

- **登录**：同一登录页输入管理员账号即可（后端 Android `portal=student` 入口已放行 supervisor_manager）。
- **Tab**：仅「记录查询」「统计」两个（无「录入」「我的」）；手机底部 Tab / 平板左侧 NavigationRail 复用同一套组件。
- **记录查询** `src/pages/AdminRecords.tsx`：日期区间（默认本周）+ 年级 + 班级 + 类型（全部/扣分/加分）筛选；列表行与「我的」共用同一行布局，**没有撤销按钮**；支持滚动加载更多。
- **统计** `src/pages/AdminStats.tsx`：开始/结束日期（默认本周一~周日）+「统计」/「恢复本周」；按年级组展示班级排名（名次/班级/加分/扣分/净分），下方是「教师加减分排名（正/副班主任名下）」。
- **只读**：没有任何提交 / 撤销入口；后端对其写接口全部 403。
- 截图：`docs/v10-manager-login.png`、`docs/v10-manager-records.png`、`docs/v10-manager-stats.png`、`docs/v10-manager-records-dark.png`
- **按某一天查看（v11）**：记录查询页顶部新增「按某一天查看」卡片 —— 用日期选择器选一天 → 点「查看这一天」只看**这一天**（请求 `from=该日&to=该日`）的全部录入；另有「前一天 / 后一天」逐日切换；选中后显示「正在查看 YYYY-MM-DD 的录入」横幅（切回今天/本周即清除）。可与年级/班级/类型筛选叠加。统计页也加了「今天」快捷（`from=to=今天` 的当日统计）。
  截图：`docs/v11-manager-day-records.png`、`docs/v11-manager-day-viewed.png`、`docs/v11-manager-stats-today.png`

## 平板适配（响应式）
- 断点：`tablet`≥600dp、`wide`≥900dp（`nsh.json` tailwind.breakpoints）。
- 手机：单列 + 底部 Tab 栏；平板：左侧 NavigationRail + 我的网格（wide 三列）+ 登录居中限宽。
- **录入页两栏规则**：`twoCol() = (宽≥600 且 宽>高) 或 宽≥1000`。即**横屏平板两栏（等高对齐）**，**竖屏平板保持单栏**（评分项目不被压窄）。
- 实测：Pixel Tablet 2560×1600@320dpi（横屏 1280×800dp / 竖屏 800×1280dp）两种方向均验证。
- 截图见 `docs/fix-tablet-landscape-2col.png`、`docs/fix-tablet-portrait-1col.png`。


## 界面设计（原生 Material 风格）
- 顶栏（标题+副标题+动作）+ 底部导航两级结构；卡片承载内容；语义色（加绿/扣红）。
- 统一 `src/ui/kit.tsx` 组件层：TopBar / Btn / IconButton / Card / Field / Segmented / Picker / Empty / Icon。
- 图标为单一 SVG 家族（`src/ui/icons.ts`），无文字字符/emoji；颜色全部主题 token。
- 圆角/间距/字号来自设计令牌；深色模式自动适配。
- 截图见 `docs/v2-*.png`（登录 / 录入 / 我的 / 下拉 sheet / 深色），设计规范见 `DESIGN.md`。

## 录入限制（项目选模板 + 分值固定档位）
- 项目：扣分 / 加分都**只能从后端「扣分项模板」里选**，无自定义输入；未选项目不能提交。
- 分值：**固定 4 档 0.5 / 1 / 1.5 / 2**（与服务器 `server/utils/score.ts` 的 `SCORE_LEVELS` 完全一致），点选，不能自由输入。
  - **选中项目后自动带出其默认分值**（当默认分值属于四档时），减少一次点击，仍可手动改档。
- 某类型（如加分）后端无模板时，表单显示提示、项目下拉为空、提交被拦截；要加分需在后台「扣分项模板」加加分项。

## v8 优化（本次）
- **App 图标**：新绘制启动图标（书本 + 金色盾牌对勾 + 星星，蓝紫渐变，校园风），打包时经 `--icon assets/app-icon.png` 注入；登录页品牌位也用该图标。见 `docs/app-icon.png`。- **Toast 不再遮挡顶栏**：全局提示改为**底部浮动卡片**（带图标，位于底部导航之上），修复之前「已提交 / 登录成功」盖住页面标题的问题。
- **分值选中态修复**：修复 `ScorePicker` 因嵌套 `Each` 缓存导致「选中档位不高亮、文字不变白」的真机缺陷；现点选即红/绿实底高亮。
- **「我的」周概览**：新增本周三宫格统计（本周提交 / 本周加分 / 本周扣分），一眼掌握本周工作量。
- **「我的」只显示本人**：修正之前把 `recorder_role==='student'` 的他人记录也混入的问题，现严格按 `recorder_user_id` 过滤。
- **提交前实时汇总**：底部提交条上方显示「已选 N 项 · 合计 ±X 分」，提交结果更可控。
- 手机/平板实机截图见 `docs/v8-phone-*.png`。

## v8.1 · 空闲自动退出登录（30 分钟，纯客户端）
- **规则**：从最后一次操作（触屏 / 回到前台）算起，**连续 30 分钟无操作**即自动退出登录，回到登录页（**静默、不弹提示**）。
- **目的**：强制学生每次使用都重新登录自己的账号，避免「客户端始终保持登录 → 别人直接用已登录的机器」。
- **实现**（`src/store.ts` + `App.tsx`，纯客户端，无后端改动）：
  - 根 View `onTouchStart` 记录最近活动时间；`lifecycle` 回到前台时先按真实流逝时间判定，未超时再重置计时（后台期间计时器可能暂停，故用 `Date.now()` 墙钟兜底）。
  - 登录/恢复会话即启动 `setInterval`（15s 巡检）；空闲达 30 分钟则 `clearSession()` 并静默回登录页。
- **已实测**：无头测试（手动时钟快进）验证「空闲 30 分钟退出」与「有操作不中途退出」；模拟器上以临时短时限实测「无操作→自动回登录页」「持续操作→保持登录」均通过，随后恢复正式 30 分钟时限。

## v8.2 · 全量测试
- 使用 `nsh check`、`nsh build` 和 `nsh test` 验证应用。

## v9 · 平板横屏优化（本次，对齐网页端实现形式）
参照网页监督员界面的布局，完善平板横屏体验：
- **Toast 不再遮挡提交按钮**：全局 Toast 位置由固定 `bottom:76` 改为按当前底部家具动态计算——录入页提交条（≈112dp）+ 手机底部 Tab（≈64dp）+ 12，Toast 稳定浮在「提交」按钮**之上**，不再盖住按钮。
- **矮横屏紧凑模式**：新增 `compact()` 判定（两栏 且 `height < 720dp`）；命中时内边距/栅格间距收窄（`p-6 gap-6 → p-4 gap-4`），对应网页端 `@media (min-width:768px) and (max-height:700px)` 的紧凑模式。确保平板横屏即使被系统栏/分屏压缩高度，**检查对象 + 评分项目 + 提交按钮仍一屏放下、无需下滑**。
- **两栏判定保持**：`twoCol() = (width≥600 且 width>height) 或 width≥1000`——横屏平板两栏、竖屏平板单栏（不压窄评分项目），手机单列。
- 验证（Playwright 浏览器渲染 1280×800 / 1024×600 / 820×1180 / 390×844）：两栏正常、提交按钮均在首屏可见、Toast 在按钮之上；截图见 `docs/v9-tablet-land-*.png`、`docs/v9-phone-mine.png`。
- **日期改用系统日期控件**：录入页「日期」由文本输入改为 **`nsh/mobile` 的 `DateTimePicker`（Android 原生系统日期选择器）**——点击弹出系统日历对话框（Material 日历，年月切换、日格选择、Cancel/OK）；`max=今天` 使未来日期置灰不可选。桌面/Web 无此原生控件，自动回退为文本输入（供开发预览）。新增 `ui` 层组件 `DateField`（`src/ui/kit.tsx`）封装，页面从 `ui` 层使用。实机截图 `docs/v9-datefield-record.png`（原生日期胶囊）、`docs/v9-datefield-dialog.png`（系统日历对话框）。

## v10 · 空闲退出改为 20 分钟 + 登录默认英文输入法
- **空闲自动退出（30 分钟 → 20 分钟）**：`src/store.ts` 的 `IDLE_LIMIT_MS` 由 `30 * 60 * 1000` 改为 `20 * 60 * 1000`；连续 20 分钟无操作即静默退出、回到登录页，规则与实现方式不变。
- **登录默认英文输入法**：登录页账号框改用 `keyboardType="email-address"`（拉丁/英文键盘，不支持中文联想）、`autoCorrect={false}`、`autoComplete="username"`；密码框保持密码键盘（本身即英文），补充 `autoComplete="current-password"`、`autoCorrect={false}`。为此在 `src/ui/kit.tsx` 的 `Field` 上新增 `autoComplete` / `autoCorrect` 透传。
- 无头测试相应更新：空闲退出断言由「快进 31 分钟」改为「快进 21 分钟」触发 20 分钟阈值。

## 测试覆盖
- **无头测试**（`nsh test`）**19 项**，覆盖登录、超时与手动重试、升级迁移旧服务器地址、恢复自定义地址、录入与撤销、筛选和空闲退出。
- **Android 运行时测试**（`nsh test --target android`）在 API 35 arm64 模拟器上运行同一套测试。
- **真机 APK + 真后端联调**：APK 安装启动、登录真账号、真实数据加载、提交扣分真写库、撤销作废，全部通过。

详细测试报告与截图见 `docs/安卓测试报告.md`、`docs/android-*.png`。
安卓测试中发现并修复的 4 个真机问题（下拉可选中性、提交条遮挡、软键盘顶起、下拉弹层样式）见报告第四节。
