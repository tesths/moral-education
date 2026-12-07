<template>
  <UApp :toaster="{ position: 'top-right', expand: true, duration: 4000 }">
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
    <!-- PWA：安装到桌面引导（可关闭，关闭后一段时间不再提示） -->
    <ClientOnly>
      <InstallPrompt />
    </ClientOnly>
  </UApp>
</template>

<script setup lang="ts">
import { ANDROID_STUDENT_LOGIN, retiredStudentRedirect } from '~/utils/studentPortal'

// 首屏的登录态跳转放在水合完成之后，避免 SSR（无 localStorage）与客户端跳转不一致触发 hydration mismatch。
onMounted(() => {
  if (!import.meta.client) return
  const path = useRoute().path
  const token = localStorage.getItem('deyu_token')
  let role = ''
  try {
    const u = localStorage.getItem('deyu_user')
    role = u ? (JSON.parse(u).role || '') : ''
  } catch { role = '' }

  const retiredRedirect = retiredStudentRedirect(path, role)
  if (retiredRedirect) {
    if (role === 'student') {
      localStorage.removeItem('deyu_token')
      localStorage.removeItem('deyu_user')
      localStorage.removeItem('deyu_roles')
    }
    navigateTo(retiredRedirect)
    return
  }

  // 教师端首屏
  if (token && path === '/login') {
    if (role === 'student') {
      localStorage.removeItem('deyu_token')
      localStorage.removeItem('deyu_user')
      localStorage.removeItem('deyu_roles')
      navigateTo(ANDROID_STUDENT_LOGIN)
      return
    }
    navigateTo('/')
  } else if (!token && path !== '/login') {
    navigateTo('/login')
  } else if (token && role === 'student' && path !== '/login') {
    localStorage.removeItem('deyu_token')
    localStorage.removeItem('deyu_user')
    localStorage.removeItem('deyu_roles')
    navigateTo(ANDROID_STUDENT_LOGIN)
  }
})
</script>
