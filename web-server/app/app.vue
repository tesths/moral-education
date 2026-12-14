<template>
  <UApp :toaster="{ position: 'top-right', expand: true, duration: 4000 }">
    <NuxtLayout v-if="authReady || isLoginPage" :name="layout">
      <NuxtPage />
    </NuxtLayout>
    <!-- 首屏等待客户端恢复登录身份（SSR 拿不到 localStorage）时显示可见的占位，
         绝不能留一片空白：即使 JS/资源加载失败，用户也能看到提示并刷新。 -->
    <div v-else class="app-boot" data-testid="app-boot">
      <p class="app-boot__title">德育管理系统</p>
      <p class="app-boot__text" id="app-boot-text">正在加载…</p>
      <p class="app-boot__hint">如果长时间停留在此页面，请<a href="/login">刷新重试</a>。</p>
    </div>
  </UApp>
</template>

<script setup lang="ts">
import { authRedirect } from '~/composables/useAuthUtils'

const { token, user, initFromStorage } = useAuth()
const { currentRoute } = useRouter()
const authReady = ref(false)
const isLoginPage = computed(() => currentRoute.value.name === 'login')
const layout = computed(() => !isLoginPage.value && user.value?.role === 'student' ? 'student' : undefined)

// 如果客户端脚本没有成功启动（例如 JS 资源 404），页面会永远停在占位上。
// 用一段内联脚本在超时后给出明确提示，避免用户「打开什么都没有」却不知所以。
useHead({
  script: [
    {
      key: 'app-boot-timeout',
      innerHTML: `(function(){try{setTimeout(function(){if(document.querySelector('[data-testid="app-boot"]')){var t=document.getElementById('app-boot-text');if(t)t.textContent='页面加载失败，请点击下方链接刷新重试。'}},10000)}catch(e){}})()`,
    },
  ],
})

// 首屏受保护页面等待浏览器恢复身份，避免 SSR 用空身份挂载错误页面。
onMounted(async () => {
  initFromStorage()
  const { path, matched } = currentRoute.value
  const redirect = matched.length && authRedirect(path, token.value, user.value)
  if (redirect) await navigateTo(redirect, { replace: true })
  authReady.value = true
})
</script>

<style scoped>
.app-boot {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 24px;
  text-align: center;
  color: #4b5563;
}
.app-boot__title {
  font-size: 20px;
  font-weight: 600;
  color: #111827;
  margin: 0;
}
.app-boot__text {
  margin: 0;
  font-size: 14px;
}
.app-boot__hint {
  margin: 0;
  font-size: 13px;
  color: #6b7280;
}
.app-boot__hint a {
  color: var(--brand-primary, #b91c1c);
  text-decoration: underline;
}
</style>
