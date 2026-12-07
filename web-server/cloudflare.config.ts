import { defineConfig } from "cf/config";

/**
 * Nuxt/Nitro 先执行 `pnpm build:cf` 生成 .output，
 * cf 使用 Wrangler bundler 打包该产物。
 * Secrets（DATABASE_URL / NUXT_JWT_SECRET）通过 cf 的 secrets 命令注入。
 */
export default defineConfig({
	worker: {
		name: "deyu-management",
		compatibilityDate: "2026-10-26",
		domains: ["deyu-stage.dididigu.com"],
		workersDev: true,
		entrypoint: "./.output/server/index.mjs",
		observability: {
			enabled: true,
		},
	},
});
