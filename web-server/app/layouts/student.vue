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
      <div class="student-topbar__actions">
        <UDropdownMenu v-if="staffRoleItems.length" :items="staffRoleItems">
          <UButton icon="i-lucide-user-round" trailing-icon="i-lucide-chevron-down" color="neutral" variant="ghost">切换身份</UButton>
        </UDropdownMenu>
        <UButton icon="i-lucide-log-out" color="neutral" variant="ghost" aria-label="退出登录" class="student-topbar__logout" @click="logout()" />
      </div>
    </header>

    <main class="student-main">
      <slot />
    </main>

    <!-- 底部 Tab：录入 / 我的 -->
    <nav class="student-tabbar" aria-label="监督员导航">
      <NuxtLink
        v-for="t in tabs"
        :key="t.to"
        :to="t.to"
        class="student-tab"
        exact-active-class="is-active"
      >
        <span class="student-tab__icon" aria-hidden="true"><UIcon :name="icons[t.to]" class="size-[22px]" /></span>
        <span class="student-tab__label">{{ t.label }}</span>
      </NuxtLink>
    </nav>
  </div>
</template>

<script setup lang="ts">
import { useIdleLogout } from '~/composables/useIdleLogout'
import { ROLE_LABEL, homeForRole, menuFor } from '~/composables/useAuthUtils'

const { user, roles, logout, switchRole } = useAuth()
const toast = useToast()

// 学生端页面标题
useHead({ title: '德育监督 · 学生端' })

useIdleLogout()

const tabs = computed(() => menuFor(user.value))
const icons: Record<string, string> = {
  '/record': 'i-lucide-clipboard-pen',
  '/mine': 'i-lucide-list',
}
const staffRoleItems = computed(() => {
  const primary = roles.value.find((r) => r.is_primary)
  if (!primary || primary.role === 'student') return []
  return roles.value.filter((r) => r.role !== 'student').map((r) => ({
    label: [ROLE_LABEL[r.role], r.grade_name, r.class_name].filter(Boolean).join(' · '),
    onSelect: async () => {
      try {
        const next = await switchRole(r.id)
        if (next) reloadNuxtApp({ path: homeForRole(next.role), force: true })
      } catch {
        toast.add({ title: '切换身份失败，请重试', color: 'error' })
      }
    },
  }))
})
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
.student-topbar__actions { display: flex; align-items: center; gap: 4px; }
.student-topbar__logout { min-width: 42px; min-height: 42px; justify-content: center; }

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
