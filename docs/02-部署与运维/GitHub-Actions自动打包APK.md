# GitHub Actions 自动打包安卓 APK

> 结论先说：**能**。本项目安卓端用 NSH（Native Shell），NSH 官方明确支持在 **Linux / macOS / Windows** 上执行 `nsh package --target android`，产物是可直接安装的 `.apk`。GitHub Actions 提供 `ubuntu-latest` 免费 runner，完全够用。

对应工作流文件：[`.github/workflows/android-apk.yml`](../../.github/workflows/android-apk.yml)

---

## 一、为什么可行（技术依据）

- 本项目是 **TSX 版 NSH 应用**（无 Rust 自身代码）：`nsh package --target android` 用**预编译 runtime** 出包，**不需要 Rust/NDK/Gradle**。
- NSH 官方安装文档「Platforms and prerequisites」：`android` → **Develop and package on: macOS, Windows or Linux**，需要 **Android SDK + JDK**（用 SDK 里的 `aapt2`/`zipalign`/`apksigner`）。
- Linux runner 上：`nsh` 用官方脚本一键装；Android 运行时（约 289MB）作为 **component**，首次用 `--target android` 会自动下载，也可用 `nsh component add android` 预取。

> 已在本机用同样的命令序列实测：`nsh check` → `nsh build` → `nsh package App.tsx --target android` 成功产出 `德育监督.apk`（arm64-v8a + armeabi-v7a，debug 签名，可安装）。CI 只是把「本机」换成 Linux runner，命令一致。

## 二、工作流做了什么

`.github/workflows/android-apk.yml`：在 `ubuntu-latest` 上

1. `actions/checkout`
2. `setup-java@v4`（Temurin **JDK 17**，`apksigner`/`keytool` 需要 Java）
3. `android-actions/setup-android@v3`（装 `platform-tools`、`platforms;android-35`、`build-tools;35.0.0`，并把 `ANDROID_HOME` 写入环境）
4. 官方脚本安装 NSH，加入 `PATH`
5. `nsh component add android` 预取 Android 运行时
6. `nsh check && nsh build && nsh test`（类型 + 打包 + 14 个集成测试）
7. `nsh package App.tsx --target android --out .nsh/out`
8. `apksigner verify` + `zipalign -c` 校验签名与对齐
9. `upload-artifact`：产物名 **deyu-android-apk**，保留 30 天

**触发**：手动（Run workflow）/ push 到 main 改到 `android-app/` 时 / 打 `v*` tag。

## 三、怎么用

1. 把本仓库推到 GitHub（当前 remote：`tesths/moral-education`）。
2. 打开仓库 **Actions** → 左侧 **Build Android APK** → **Run workflow**。
3. 构建完在该次运行页面底部 **Artifacts** 下载 `deyu-android-apk.zip`，解压即得 `德育监督.apk`。

## 四、正式签名（可选）

默认是 **debug 签名**（可直接安装 / 内部测试，不能上架应用商店）。要出**正式签名包**：

1. 本地生成 keystore：
   ```bash
   keytool -genkeypair -v -keystore release.keystore -alias deyu \
     -keyalg RSA -keysize 2048 -validity 10000
   base64 -i release.keystore | pbcopy   # 复制到剪贴板
   ```
2. 仓库 **Settings → Secrets and variables → Actions** 新增：
   - `ANDROID_KEYSTORE_BASE64`（上面的 base64）
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS`（如 `deyu`）
3. 打开工作流文件里被注释的 **Package APK (release signing)** 步骤、删掉 debug 步骤（文件里有注释说明）。

> 安全提醒：keystore 与口令是最高机密，只放 Secrets，不要进仓库。

## 五、注意事项 / 坑

| 事项 | 说明 |
|---|---|
| **首次下载慢** | Linux 发行包不含 android 运行时，首次约下载 289MB（`nsh component add android`）。runner 每次全新，缓存可加速但要额外配置；不加也能跑，耗时 1~3 分钟。 |
| **Linux 运行时 vs 打包** | NSH 文档提到「Linux 上 Android 运行时从 checkout 构建」，指的是**从源码自建 NSH** 的场景；用**官方发行版 + component**（本工作流做法）即走预编译，无需 checkout。 |
| **网络** | `nsh.dev`、`github.com/releases`、`dl.google.com`（SDK）、npm 需可访问；GitHub 公网 runner 默认可达。国内自托管 runner 需自备代理。 |
| **免费额度** | 公开仓库 Actions 免费不限量；私有仓库每月有免费分钟数（Ubuntu 1× 计费）。 |
| **只出 APK 不需要 iOS** | iOS `.ipa` 只能在 macOS runner + Xcode 出，需自建 mac runner 或付费 macOS runner（10× 计费）。本项目只发安卓，无需。 |
| **`build-tools` 版本** | 工作流校验步骤用 `ls build-tools/*` 取最新，不写死小版本，避免 patch 变动失配。 |

## 六、可选扩展

- **缓存 NSH 运行时**：加 `actions/cache` 缓存 `~/.nsh` 与 `~/.android/debug.keystore`，二次构建更快。
- **发布 Release**：tag `v*` 时用 `softprops/action-gh-release` 把 APK 附到 Release，便于分发。
- **Web 端 CI**：另建 job 在 `web-server/` 跑 `pnpm install && pnpm test`（144 测试），PR 门禁。

## 七、验证状态

- ✅ 工作流 YAML 语法校验通过（9 steps）。
- ✅ 命令序列（check/build/test/package）已在本机真实执行并成功出包。
- ⏳ 未在 GitHub 真实 runner 上跑过（本机无法触发 GitHub Actions）；首次运行若遇网络/版本差异，按「注意事项」排查，通常只需调 `nsh component add android` 的下载或 build-tools 版本。
