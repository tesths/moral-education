# 德育监督 Android 客户端 —— 隔离工具链环境（类似 venv 的用法）
# 用法：source ./env-android.sh  然后再运行 nsh 命令。
# 所有工具都装在 ~/deyu-toolchain/ 下，不污染系统。

export DEYU_TOOLCHAIN="$HOME/deyu-toolchain"
export JAVA_HOME="$DEYU_TOOLCHAIN/jdk/Contents/Home"
export ANDROID_HOME="$DEYU_TOOLCHAIN/android-sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$HOME/.local/bin:$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"

echo "已加载德育安卓工具链："
echo "  JAVA_HOME=$JAVA_HOME"
echo "  ANDROID_HOME=$ANDROID_HOME"
"$JAVA_HOME/bin/java" -version 2>&1 | head -1
