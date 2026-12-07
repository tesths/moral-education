<template>
  <div class="stu-redirect">
    <p>加载中…</p>
  </div>
</template>

<script setup lang="ts">
// 学生端首页：进入「录入」。
// 注意：绝不能在 SSR 阶段 navigateTo——服务端没有 localStorage/token，
// 服务端重定向会把「/student」当成未登录而跳到教师登录 /login。
// 因此只在客户端挂载后，按当前身份决定去向。
definePageMeta({ layout: 'student' })

const { initFromStorage, user } = useAuth()
onMounted(() => {
  initFromStorage()
  const target = user.value?.role === 'student' ? '/student/record' : '/student/login'
  navigateTo(target, { replace: true })
})
</script>

<style scoped>
.stu-redirect {
  min-height: 60vh;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #9aa0a8;
  font-size: 14px;
}
</style>
