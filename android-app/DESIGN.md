# 德育监督 · Android 客户端 — 设计规范（DESIGN.md）

> NSH（Native Shell, TSX）应用。本文件记录：设计标准、主题令牌、组件层、动效清单、目标平台。
> 改动任何界面前先读本文件与 `.agents/skills/nsh-design-guides`。

## 1. 设计语言

**原生 Material 风格的移动端界面**：清晰的顶栏 + 底部导航两级结构，卡片承载内容，语义色表达加/扣分，大触控目标，克制的层次。

- 层级：顶栏（页面标题 + 副标题 + 动作）→ 区块标签（小号大写 muted）→ 卡片分组 → 正文/次要文字。
- 一屏一个主色动作（主按钮或顶部动作），强色/徽章克制。
- **禁止**：文字字符当图标（`▾ ＋ ✕`）或 emoji 当图标；裸 hex/rgb/调色板类名（`bg-red-600`）；卡片套卡片。
- 目标平台：**Android 手机 + Android 平板**（主），Web 供开发预览。

### 响应式（手机 / 平板）

断点（`nsh.json` `tailwind.breakpoints`）：`tablet` = 600dp、`wide` = 900dp。用 `windowSize()` 与 `tablet:` / `wide:` 变体切换：

| 区域 | 手机 / 平板竖屏 | 平板横屏 / 超宽屏 |
|---|---|---|
| 导航 | 底部 Tab 栏 | 左侧 **NavigationRail**（品牌 + 录入/我的 + 退出） |
| 录入页 | **单列顺排**（竖屏平板也单列，评分项目不压缩） | **两栏**：左「检查对象 + 类型」定宽 340dp，右「评分项目」占满剩余；两栏 `items-stretch` 等高、label 顶部对齐 |
| 我的 | 单列卡片 | **网格** `grid-cols-2`（`wide`: 3 列） |
| 登录 | 单列 | 居中、限宽 440dp |

**录入页两栏判定（关键）**：不是单纯宽度断点，而是 `twoCol() = (width >= 600 && width > height) || width >= 1000`：
- 只有**横屏且够宽**（宽>高，如平板横屏 1280×800）或**超宽屏**（≥1000dp）才两栏 —— 修复横屏两栏对齐；
- **竖屏平板（高>宽，如 800×1280）保持单栏** —— 修复竖屏平板「评分项目被压窄」。手机竖屏/横屏同理按此规则。

导航栏（NavigationRail）仍按 `width >= 600` 切换（竖屏平板显示左栏 + 单列表单，视觉正常）。


## 2. 主题令牌（token-only）

颜色全部来自主题，`nsh.json` 的 `tailwind.colors` 定义状态色，其它用默认 shadcn 令牌：

| 角色 | 用法 | 来源 |
|---|---|---|
| 主色 | 主按钮、选中态、活动导航、徽标 | `bg-primary` / `text-primary` / `text-primary-foreground` |
| 背景 / 卡片 | 页面 / 卡片表面 | `bg-background` / `bg-card` |
| 正文 / 次要 | 主文字 / 元信息 | `text-foreground` / `text-muted-foreground` |
| 边框 | 卡片、输入框、分隔 | `border-border` |
| 加分（绿） | 加分按钮/徽章、'撤销'以外的成功 | `bg-success` / `text-success` / `bg-success-soft` |
| 扣分（红） | 扣分按钮/徽章、危险/作废 | `bg-danger` / `text-danger` / `bg-danger-soft` |
| 危险动作 | 撤销/作废图标 | `token("destructive")` |

圆角：`nsh.json` 定义 `radius.field=12 / card=18 / sheet=24`，类名 `rounded-field` / `rounded-card` / `rounded-sheet`（控件 tighter、卡片软、弹层最软；同心嵌套）。
间距：用 Tailwind 步长（4pt/步）；组间 `gap-4`、卡片内 `gap-3`、控件内 `gap-1.5`。
字体：`text-xl`(标题) / `text-base`(正文) / `text-sm`(次要) / `text-xs`(标签、时间)；≤2-3 字号/屏。

**图标**：单一 SVG 家族（Lucide 风格，`src/ui/icons.ts` 内联 data URI），经 `Icon` 组件用 `tintColor=token(...)` 染色；尺寸 18/22/30。

## 3. 组件层（`src/ui/kit.tsx`）

建在 `nsh/base` 之上，页面只用这些、不直接用 base 控件、不逐屏写样式：

- `Icon` — SVG 图标，token 染色。
- `TopBar` — Material 顶栏：标题 + 副标题 + 右侧动作。
- `Btn` — 变体 `primary|secondary|danger|success|ghost|outline`；尺寸 `sm|md|lg`（高度 40/48/54dp）；可带图标；按压 `active:scale-[0.98]`。
- `IconButton` — 方形 44dp 圆形按压，带 `accessibilityLabel`。
- `Card` — 圆角卡片表面（`dimmed` 半透明作废态）。
- `Label` — 区块小号大写标签。
- `Field` — 填充式输入框（标签、键盘类型、回车提交、48dp）。
- `Segmented` — 分段控件（扣分/加分），选中实色。
- `Picker` — 封装 `Select`：手机为底部 sheet（`rounded-t-sheet` + 遮罩 + 全宽行），`chevronDown` 图标触发。
- `Empty` — 图标圆形 + 标题 + 提示空状态。

## 4. 动效清单（Motion inventory）

| 状态变化 | 触发 | 工具 | 令牌/细节 |
|---|---|---|---|
| 按钮按下 | 手指 | `active:scale-[0.98]` / `active:opacity-90` | 帧内可见；不移动布局 |
| 分段切换 | 点扣/加 | 实色块切换 + 文字变色 | 即时 |
| 选择器打开 | 点触发 | 底部 sheet 上滑 + 遮罩渐入（`Select` 原生） | 原生 sheet 动效 |
| 提交成功 | 提交返回 | **底部** Toast（图标 + 卡片）入场 + 2.8s 淡出，位于底部导航之上 | `ToastStack`（`bottom:76`） |
| 撤销成功 | 撤销返回 | 行变半透明 + '已作废' 出现 | 响应式重绘 |
| Tab 切换 | 底栏 | 图标/文字转主色 + 活动胶囊底 | 即时 |

每条均在 Android 实机截图核对（见 docs/v2-*.png，浅/深色）。

## 5. 屏幕

- **登录**：品牌图标块 + 标题；账号/密码填充输入；主按钮（回车亦可提交）；可展开服务器设置。顶对齐，键盘弹起仍可滚动到按钮。
- **录入**：顶栏；「检查对象」卡片（年级/班级并排 Picker + 日期）；「评分类型」分段（扣/加）；「评分项目」编号卡（项目 Picker + 自定义 + 分值/理由），可添加多项；底部红色/绿色主提交条。
- **我的**：顶栏（用户名 + 退出图标）；记录卡片：分数徽章（扣红/加绿）+ 项目 + 班级·分类 + 理由 + 时间 + 撤销图标；作废行变灰 + 徽标；空状态。
- **记录查询（文明礼仪监督员管理员 · 只读）**：顶栏「记录查询 / 文明礼仪监督员管理员 · 只读」；**「按某一天查看」卡**（DateField 选一天 + 「查看这一天」主按钮 + 「前一天 / 后一天」步进；选中后显示「正在查看 YYYY-MM-DD 的录入」横幅）、筛选卡（今天/本周快捷按钮、开始/结束日期、年级/班级 Picker、类型 Segmented 全部/扣分/加分、查询按钮）；下方「共 N 条」+ 记录列表（复用「我的」同一行布局：项目 + 班级·分类·理由·录入人（角色）·时间 + 分数），**无撤销按钮**；滚动加载更多；空/错误态。
- **周/月统计（文明礼仪监督员管理员 · 只读）**：顶栏「周/月统计」；日期区间卡（开始/结束 DateField、统计 / 恢复本周、「统计区间：from ~ to」）；按年级组分组卡片「X年级排名」：名次胶囊 + 班级 + 加分/扣分/净分（绿/红语义色）；下方「教师加减分排名（正/副班主任名下）」（按年级分组）；空状态。
- **管理员 Tab 集**：`MANAGER_TABS = 记录查询 / 统计`（底部 Tab + 平板 NavigationRail 同一套 TabDef 驱动）。

### 管理员（supervisor_manager）动效清单补充

| 状态变化 | 触发 | 工具 | 令牌/细节 |
|---|---|---|---|
| 管理员 Tab 切换 | 点「记录查询 / 统计」 | 活动胶囊 + 主色文字（同 Tab 切换） | 即时 |
| 查询 / 统计点击 | 按钮 | Btn 的 `active:scale-[0.98]`；loading 文案「查询中… / 统计中…」 | 即时 |
| 筛选 Picker 打开 | 点触发 | 底部 sheet（复用 Picker） | 原生 sheet |
| 类型分段切换 | 点 全部/扣分/加分 | Segmented 实色块切换 | 即时 |
| 管理员登录成功 | 登录返回 | 底部 Toast「登录成功」 | 同提交成功 |

## 6. 完成检查（Finishing checklist 摘要）

- [x] 圆角均来自 radius 令牌（field/card/sheet），同心
- [x] 字号取级；次要信息用 muted；时间 12pt
- [x] 间距取步长，组关系递增
- [x] 对齐：卡片内容同一左脊；分数徽章固定尺寸槽，缺图标不位移
- [x] 颜色全 token；一屏一主动作
- [x] 按压态全覆盖；禁用态无按压
- [x] 图标统一 SVG 家族，无文字字符/emoji
- [x] 顶部/底部保留安全区；Android 返回/键盘
- [x] 浅色 + 深色均核对（docs/v2-record-dark.png）
- [x] 空/加载/错误态齐备
- [x] 触控目标 ≥48dp（按钮 min-h-[48px]，行 ≥56dp）
