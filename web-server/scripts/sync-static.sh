#!/usr/bin/env bash
# 把最新构建的静态资源镜像到香港 VPS，供 Caddy 本地直接出（避免每次回源跨洋）。
# 用法：VPS=root@45.125.19.193 bash scripts/sync-static.sh
set -euo pipefail
cd "$(dirname "$0")/.."
VPS="${VPS:-root@45.125.19.193}"
DEST="/var/www/deyu-static"

echo "[sync-static] 打包 .output/public/{_nuxt,templates}"
tar -czf /tmp/nuxt-static.tgz -C .output/public _nuxt templates

echo "[sync-static] 上传到 $VPS:/tmp"
scp -o BatchMode=yes -o ConnectTimeout=20 /tmp/nuxt-static.tgz "$VPS:/tmp/nuxt-static.tgz"

echo "[sync-static] 远端解压到 $DEST"
ssh -o BatchMode=yes "$VPS" "rm -rf $DEST/* && mkdir -p $DEST && tar -xzf /tmp/nuxt-static.tgz -C $DEST && du -sh $DEST && ls $DEST/_nuxt | wc -l"

echo "[sync-static] 完成"
