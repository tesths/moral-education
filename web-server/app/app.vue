<template>
  <UApp :toaster="{ position: 'top-right', expand: true, duration: 4000 }">
    <NuxtLayout v-if="authReady || isLoginPage" :name="layout">
      <NuxtPage />
    </NuxtLayout>
    <!-- PWA：安装到桌面引导（可关闭，关闭后一段时间不再提示） -->
    <ClientOnly>
      <InstallPrompt />
    </ClientOnly>
  </UApp>
</template>

<script setup lang="ts">
import { authRedirect } from '~/composables/useAuthUtils'

const { token, user, initFromStorage } = useAuth()
const { currentRoute } = useRouter()
const authReady = ref(false)
const isLoginPage = computed(() => currentRoute.value.name === 'login')
const layout = computed(() => !isLoginPage.value && user.value?.role === 'student' ? 'student' : undefined)

// 首屏受保护页面等待浏览器恢复身份，避免 SSR 用空身份挂载错误页面。
onMounted(async () => {
  initFromStorage()
  const { path, matched } = currentRoute.value
  const redirect = matched.length && authRedirect(path, token.value, user.value)
  if (redirect) await navigateTo(redirect, { replace: true })
  authReady.value = true
})
</script>
