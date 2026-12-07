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

  const isStudentArea = path === '/student' || path.startsWith('/student/')

  if (isStudentArea) {
    // 学生端首屏：登录页已登录学生 → 进首页；其它页无 token / 非学生 → 回学生登录
    if (path === '/student/login') {
      if (token && role === 'student') navigateTo('/student')
    } else if (!token || role !== 'student') {
      navigateTo('/student/login')
    }
    return
  }

  // 教师端首屏
  if (token && path === '/login') {
    navigateTo(role === 'student' ? '/student' : '/')
  } else if (!token && path !== '/login') {
    navigateTo('/login')
  } else if (token && role === 'student' && path !== '/login') {
    navigateTo('/student')
  }
})
</script>
