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
rsync -azc --delay-updates -e "ssh -o BatchMode=yes -o ConnectTimeout=20" \
  .output/public/_nuxt/ "$VPS:$DEST/_nuxt/"

if [[ -d .output/public/templates ]]; then
  rsync -az --delay-updates -e "ssh -o BatchMode=yes -o ConnectTimeout=20" \
    .output/public/templates/ "$VPS:$DEST/templates/"
fi

echo "[sync-static] 上传完成；远端资源目录保持可用，旧哈希文件未删除"

# 递归比对内容，包含 builds/meta 等子目录，忽略保留的历史版本和时间戳。
DIFF=$(rsync -rcni -e "ssh -o BatchMode=yes -o ConnectTimeout=20" \
  .output/public/_nuxt/ "$VPS:$DEST/_nuxt/")
if [[ -n "$DIFF" ]]; then
  echo "[sync-static] 远端资源缺失或内容不符，终止发布：" >&2
  echo "$DIFF" >&2
  exit 1
fi
echo "[sync-static] 全部 _nuxt 文件内容校验通过"
