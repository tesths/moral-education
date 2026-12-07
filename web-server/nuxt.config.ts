// https://nuxt.com/docs/api/configuration/nuxt-config
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// 部署到 Cloudflare 时使用 cloudflare_module preset；本地构建保持 node preset 以兼容 vitest e2e
const isCloudflareBuild = process.env.DEPLOY_TARGET === 'cloudflare'

export default defineNuxtConfig({
  modules: ['@nuxt/ui', '@nuxt/test-utils/module'],
  devtools: { enabled: false },
  // Edge preset 默认把 server bundle 切到 remote，SSR 与客户端图标渲染不一致会触发 hydration mismatch
  // 大陆访问：不再依赖 api.iconify.design 等海外 CDN，改为构建期把用到的 lucide 图标打进本地包
  icon: {
    serverBundle: 'local',
    clientBundle: {
      // 扫描源码中使用的 i-lucide-* 图标并内联，避免运行时向海外 Iconify 接口按需拉取
      scan: true,
      sizeLimitKb: 256,
    },
  },
  css: ['~/assets/css/main.css'],
  compatibilityDate: '2026-10-26',
  app: {
    head: {
      htmlAttrs: { lang: 'zh-CN' },
      title: '德育管理系统 · 教师端',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        // ---- PWA / 添加到主屏幕 ----
        { name: 'description', content: '以班级为核心的德育评分管理：整年级加减分、记录查询、周月统计。' },
        { name: 'theme-color', content: '#b91c1c' },
        // iOS 全屏独立运行（无 Safari 地址栏），配合 manifest display: standalone
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'mobile-web-app-capable', content: 'yes' },
        // 状态栏样式：black-translucent 可让内容延伸到状态栏下（配合安全区 CSS）
        { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
        { name: 'apple-mobile-web-app-title', content: '德育教师端' },
        // 格式检测关闭，避免 iOS 把工号/日期误识别为电话链接
        { name: 'format-detection', content: 'telephone=no' },
        { name: 'application-name', content: '德育教师端' },
      ],
      link: [
        { rel: 'manifest', href: '/manifest.webmanifest' },
        { rel: 'icon', type: 'image/x-icon', href: '/icons/favicon.ico' },
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/icons/favicon-32.png' },
        // iOS 主屏图标（iOS 会忽略 manifest icons，必须用 apple-touch-icon）
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/icons/apple-touch-icon-180.png' },
        { rel: 'apple-touch-icon', sizes: '152x152', href: '/icons/apple-touch-icon-152.png' },
        { rel: 'apple-touch-icon', sizes: '167x167', href: '/icons/apple-touch-icon-167.png' },
        { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' },
        // iOS 启动图（splash）—— 用图标做占位，避免白屏
        { rel: 'apple-touch-startup-image', href: '/icons/icon-1024.png' },
      ],
    },
  },
  nitro: {
    ...(isCloudflareBuild
      ? {
          preset: 'cloudflare_module' as const,
          cloudflare: { deployConfig: true, nodeCompat: true },
          // pg 会按需 require('pg-native')（C++ 原生绑定，Cloudflare 用不到）。
          // 把它标记为 external，rollup 打包期不解析；运行时 pg 走纯 JS 分支不会真正加载它。
          rollupConfig: {
            external: ['pg-native'],
          },
        }
      : {}),
    experimental: { asyncContext: true },
  },
  runtimeConfig: {
    // 线上由 Worker Secret NUXT_JWT_SECRET 注入；本地测试用固定占位值
    jwtSecret: isCloudflareBuild ? '' : 'deyu-local-secret',
    databaseUrl: '',
    public: {},
  },
  hooks: {
    // Cloudflare 会叠加所有匹配的 _headers 规则；重写生成文件，让最具体的规则生效
    'nitro:init'(nitro) {
      nitro.hooks.hook('compiled', async () => {
        const base = nitro.options.baseURL.replace(/\/$/, '')
        const rules = Object.entries(nitro.options.routeRules)
          .filter(([, rule]: any) => rule.headers)
          .sort(([a], [b]) => a.split('/').length - b.split('/').length)
          .map(([path, rule]: any) =>
            [
              base + path.replace('/**', '/*'),
              ...Object.entries(rule.headers as Record<string, string>).flatMap(([name, value]) => [
                `  ! ${name}`,
                `  ${name}: ${value}`,
              ]),
            ].join('\n'),
          )
        await writeFile(join(nitro.options.output.publicDir, '_headers'), rules.join('\n') + '\n')
      })
    },
  },
})
