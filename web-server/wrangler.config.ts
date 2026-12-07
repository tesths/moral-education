import { defineWranglerConfig } from "wrangler/experimental-config";

/**
 * cf 使用 Wrangler bundler；Nuxt/Nitro 的构建产物在 .output。
 * 这里声明静态资源目录与构建命令（cf build/deploy 会先执行）。
 */
export default defineWranglerConfig({
  assetsDirectory: "./.output/public",
  build: {
    command: "pnpm build:cf",
  },
});
