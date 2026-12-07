import { defineConfig } from 'vitest/config'
import { defineVitestProject } from '@nuxt/test-utils/config'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '~~': root.replace(/\/$/, ''),
      '@@': root.replace(/\/$/, ''),
    },
  },
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json-summary'],
      // 核心可测逻辑：业务工具函数 + 前端 composables。
      // API 端点（server/api/*）为声明式薄封装，其行为由 e2e 功能测试覆盖，
      // 因为是独立构建进程运行，v8 无法跨进程收集，故不纳入行覆盖率统计。
      include: ['server/utils/**/*.ts', 'app/composables/**/*.ts'],
      // Browser lifecycle hooks are exercised by `scripts/pwa-verify.mjs`,
      // whose browser process cannot contribute to the unit V8 report.
      exclude: [
        'server/utils/db.ts',
        'server/utils/session.ts',
        'app/composables/usePwaInstall.ts',
      ],
      thresholds: {
        lines: 90,
        functions: 90,
        statements: 90,
        branches: 90,
      },
    },
    projects: [
      {
        resolve: {
          alias: {
            '~~': root.replace(/\/$/, ''),
            '@@': root.replace(/\/$/, ''),
          },
        },
        test: {
          name: 'unit',
          include: ['test/unit/**/*.spec.ts'],
          environment: 'node',
        },
      },
      await defineVitestProject({
        test: {
          name: 'nuxt',
          include: ['test/nuxt/**/*.spec.ts'],
          environment: 'nuxt',
        },
      }),
      {
        resolve: {
          alias: {
            '~~': root.replace(/\/$/, ''),
            '@@': root.replace(/\/$/, ''),
          },
        },
        test: {
          name: 'e2e',
          include: ['test/e2e/**/*.spec.ts'],
          environment: 'node',
          testTimeout: 60000,
          hookTimeout: 120000,
        },
      },
    ],
  },
})
