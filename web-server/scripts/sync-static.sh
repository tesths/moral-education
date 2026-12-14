#!/usr/bin/env bash
# 把最新构建的静态资源镜像到香港 VPS，供 Caddy 本地直接出（避免每次回源跨洋）。
# 用法：VPS=root@45.125.19.193 bash scripts/sync-static.sh
set -euo pipefail
cd "$(dirname "$0")/.."
VPS="${VPS:-root@45.125.19.193}"
DEST="/var/www/deyu-static"

if [[ ! -d .output/public/_nuxt ]]; then
  echo "[sync-static] missing .output/public/_nuxt; run pnpm build:cf first" >&2
  exit 1
fi

echo "[sync-static] 先上传新资源；保留旧哈希文件，避免已打开页面丢失代码分块"
ssh -o BatchMode=yes -o ConnectTimeout=20 "$VPS" "mkdir -p '$DEST/_nuxt' '$DEST/templates'"
rsync -az --delay-updates -e "ssh -o BatchMode=yes -o ConnectTimeout=20" \
  .output/public/_nuxt/ "$VPS:$DEST/_nuxt/"

if [[ -d .output/public/templates ]]; then
  rsync -az --delay-updates -e "ssh -o BatchMode=yes -o ConnectTimeout=20" \
    .output/public/templates/ "$VPS:$DEST/templates/"
fi

echo "[sync-static] 上传完成；远端资源目录保持可用，旧哈希文件未删除"

# 同步后核对：本地 _nuxt 的每个文件都必须已在远端。
# （rsync 偶尔「退出码 0 但文件没到」/半途断开 → 新 HTML 引用的入口 JS 404 → 白屏）
echo "[sync-static] 核对远端文件清单…"
REMOTE_LIST=$(ssh -o BatchMode=yes -o ConnectTimeout=20 "$VPS" "ls -1 '$DEST/_nuxt'")
MISSING=0
while IFS= read -r f; do
  if ! grep -qxF "$f" <<<"$REMOTE_LIST"; then
    echo "[sync-static] 远端缺少: $f" >&2
    MISSING=1
  fi
done < <(ls -1 .output/public/_nuxt)
if [[ "$MISSING" -ne 0 ]]; then
  echo "[sync-static] 核对失败：远端缺少文件，不要部署新 Worker" >&2
  exit 1
fi
echo "[sync-static] 核对通过：远端 _nuxt 已包含本次构建的全部文件"
