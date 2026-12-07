<template>
  <div class="student-shell">
    <!-- 顶部：品牌 + 当前监督员 -->
    <header class="student-topbar">
      <div class="student-topbar__brand">
        <span class="student-topbar__logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></svg>
        </span>
        <div class="student-topbar__title">
          <span class="student-topbar__name">德育监督</span>
          <span class="student-topbar__sub">{{ user?.name || '文明礼仪监督员' }}</span>
        </div>
      </div>
      <button type="button" class="student-topbar__logout" aria-label="退出登录" @click="logout('/student/login')">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>
      </button>
    </header>

    <main class="student-main">
      <slot />
    </main>

    <!-- 底部 Tab：录入 / 我的 -->
    <nav class="student-tabbar">
      <NuxtLink
        v-for="t in tabs"
        :key="t.to"
        :to="t.to"
        class="student-tab"
        :class="{ 'is-active': isActive(t.to) }"
      >
        <span class="student-tab__icon" v-html="t.icon" />
        <span class="student-tab__label">{{ t.label }}</span>
      </NuxtLink>
    </nav>
  </div>
</template>

<script setup lang="ts">
import { useIdleLogout } from '~/composables/useIdleLogout'
import { ROLE_LABEL } from '~/composables/useAuthUtils'

const { user, logout, initFromStorage } = useAuth()
const route = useRoute()
onMounted(() => initFromStorage())

// 学生端页面标题
useHead({ title: '德育监督 · 学生端' })

// 空闲自动退出（学生端）：默认 20 分钟。
// 支持 ?idleSec=NN 覆盖（仅用于验收/自测，方便用很短的窗口验证自动退出）。
const idleLimitMs = (() => {
  if (import.meta.client) {
    const q = Number(new URLSearchParams(window.location.search).get('idleSec'))
    if (Number.isFinite(q) && q > 0) return q * 1000
  }
  return 20 * 60 * 1000
})()
useIdleLogout({ limitMs: idleLimitMs, tickMs: Math.min(5000, Math.max(500, Math.floor(idleLimitMs / 3))), redirect: '/student/login' })

const tabs = [
  {
    to: '/student/record',
    label: '录入',
    icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  },
  {
    to: '/student/mine',
    label: '我的',
    icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/></svg>',
  },
]

function isActive(to: string) {
  return route.path === to || route.path.startsWith(to + '/')
}
</script>

<style scoped>
.student-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: #f7f7f8;
}
.student-topbar {
  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: calc(env(safe-area-inset-top) + 10px) 16px 10px;
  background: #fff;
  border-bottom: 1px solid #eee;
}
.student-topbar__brand { display: flex; align-items: center; gap: 10px; }
.student-topbar__logo {
  width: 36px; height: 36px; border-radius: 11px;
  background: linear-gradient(160deg, #0f52c5, #4147d1);
  color: #fff; display: flex; align-items: center; justify-content: center;
  flex-shrink: 0;
}
.student-topbar__title { display: flex; flex-direction: column; line-height: 1.15; }
.student-topbar__name { font-size: 16px; font-weight: 700; color: #111827; }
.student-topbar__sub { font-size: 12px; color: #8a8f98; }
.student-topbar__logout {
  width: 42px; height: 42px; border: 0; background: transparent; color: #8a8f98;
  border-radius: 10px; cursor: pointer; display: flex; align-items: center; justify-content: center;
  -webkit-tap-highlight-color: transparent;
}
.student-topbar__logout:active { background: #f2f3f5; }

.student-main { flex: 1; overflow-y: auto; }

.student-tabbar {
  position: sticky;
  bottom: 0;
  z-index: 30;
  display: flex;
  background: #fff;
  border-top: 1px solid #eee;
  padding-bottom: env(safe-area-inset-bottom);
}
.student-tab {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 8px 0 6px;
  text-decoration: none;
  color: #9aa0a8;
  -webkit-tap-highlight-color: transparent;
}
.student-tab__icon { display: flex; padding: 4px 18px; border-radius: 999px; transition: background .15s; }
.student-tab__label { font-size: 12px; font-weight: 600; }
.student-tab.is-active { color: #b91c1c; }
.student-tab.is-active .student-tab__icon { background: rgba(185, 28, 28, 0.1); }
</style>
