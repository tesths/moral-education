<template>
  <div class="min-h-screen bg-default">
    <UHeader class="border-b border-default">
      <template #left>
        <NuxtLink to="/" class="flex items-center gap-2 text-highlighted font-bold text-lg shrink-0">
          <AppLogo class="size-7" />
          德育管理系统
        </NuxtLink>
      </template>

      <UNavigationMenu
        :items="navItems"
        variant="pill"
        color="primary"
        highlight
        highlight-color="primary"
        class="hidden sm:flex flex-1 justify-center"
      />

      <template #right>
        <div class="flex items-center gap-2">
          <UDropdownMenu v-if="user" :items="userMenu" :content="{ align: 'end' }">
            <UButton color="neutral" variant="ghost" size="sm" class="touch-btn" :ui="{ trailingIcon: 'size-4' }" data-testid="role-switcher">
              <UAvatar :name="user.name" size="xs" color="primary" />
              <span class="hidden md:inline font-medium whitespace-nowrap">
                {{ user.name }} · {{ ROLE_LABEL[user.role] }}
                <span v-if="currentBinding" class="text-muted font-normal">· {{ currentBinding }}</span>
              </span>
              <template #trailing>
                <UIcon name="i-lucide-chevron-down" class="size-4 text-muted" />
              </template>
            </UButton>
          </UDropdownMenu>
          <UButton
            v-if="user"
            icon="i-lucide-log-out"
            color="neutral"
            variant="ghost"
            size="sm"
            class="touch-btn hidden sm:inline-flex whitespace-nowrap"
            @click="logout()"
          >退出</UButton>
        </div>
      </template>
    </UHeader>

    <!-- 移动端导航：小屏下导航菜单隐藏，这里用横向按钮组保证可用 -->
    <div class="sm:hidden border-b border-default bg-default sticky top-0 z-40">
      <UContainer class="py-2">
        <div class="flex gap-1 overflow-x-auto whitespace-nowrap">
          <UButton
            v-for="item in menu"
            :key="item.to"
            :to="item.to"
            :icon="item.icon"
            :variant="isActive(item.to) ? 'solid' : 'ghost'"
            :color="isActive(item.to) ? 'primary' : 'neutral'"
            size="sm"
            class="touch-btn shrink-0"
          >{{ item.label }}</UButton>
        </div>
      </UContainer>
    </div>

    <UMain class="py-3 sm:py-4 safe-bottom">
      <UContainer>
        <slot />
      </UContainer>
    </UMain>
  </div>
</template>

<script setup lang="ts">
import { ROLE_LABEL, homeForRole, isMenuActive, menuFor, type RoleInfo } from '~/composables/useAuthUtils'

const { user, roles, logout, initFromStorage, switchRole } = useAuth()
const route = useRoute()
onMounted(() => initFromStorage())

const ICONS: Record<string, string> = {
  '/': 'i-lucide-layout-dashboard',
  '/record': 'i-lucide-clipboard-pen',
  '/grade-record': 'i-lucide-clipboard-list',
  '/records': 'i-lucide-list-filter',
  '/stats': 'i-lucide-chart-no-axes-column-increasing',
  '/admin': 'i-lucide-settings-2',
}

const rawMenu = computed(() => menuFor(user.value))
const menu = computed(() => rawMenu.value.map((m) => ({ ...m, icon: ICONS[m.to] || 'i-lucide-circle' })))

// UNavigationMenu 依据当前路由自动高亮，这里把图标带上即可
const navItems = computed(() => menu.value.map((m) => ({
  label: m.label,
  to: m.to,
  icon: m.icon,
})))

/** 可切换身份：优先用 user.allRoles，回退到 useAuth 的 roles 状态 */
const roleList = computed<RoleInfo[]>(() => {
  const all = user.value?.allRoles
  return Array.isArray(all) && all.length ? all : (roles.value || [])
})

/** 当前身份记录：优先 roleId，旧 token 无 roleId 时回退主身份/第一条 */
const currentRole = computed<RoleInfo | null>(() => {
  const list = roleList.value
  const rid = user.value?.roleId
  return list.find((r) => r.id === rid)
    ?? list.find((r) => r.is_primary)
    ?? list[0]
    ?? null
})

function bindingOf(r: RoleInfo): string {
  return [r.grade_name, r.class_name].filter(Boolean).join(' · ')
}

/** 顶部当前身份文案的年级/班级补充 */
const currentBinding = computed(() => currentRole.value ? bindingOf(currentRole.value) : '')

const userMenu = computed(() => {
  const currentId = currentRole.value?.id ?? null
  const roleItems = roleList.value.map((r) => {
    const binding = bindingOf(r)
    const isCurrent = r.id === currentId
    return {
      type: 'checkbox' as const,
      label: binding ? `${ROLE_LABEL[r.role]} · ${binding}` : ROLE_LABEL[r.role],
      checked: isCurrent,
      onSelect: isCurrent ? undefined : async () => {
        try {
          const next = await switchRole(r.id)
          // 切换后菜单/工作台/权限都按新身份重算：整页刷新确保页面数据重新拉取
          if (next) reloadNuxtApp({ path: homeForRole(next.role), force: true })
        } catch (e) {
          console.error('切换身份失败', e)
          window.alert('切换身份失败，请重试')
        }
      },
    }
  })
  return [
    roleItems.length ? roleItems : [{ label: '当前身份', type: 'label' as const }],
    [{
      label: '退出登录',
      icon: 'i-lucide-log-out',
      color: 'error' as const,
      onSelect: () => logout(),
    }],
  ]
})

function isActive(to: string) {
  return isMenuActive(route.path, to)
}
</script>
