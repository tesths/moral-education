<template>
  <div class="stu-login">
    <div class="stu-login__inner">
      <div class="stu-login__brand">
        <img src="/icons/icon-192.png" alt="" class="stu-login__logo" width="84" height="84" />
        <h1 class="stu-login__title">德育监督</h1>
        <p class="stu-login__sub">文明礼仪监督员 · 手机打分</p>
      </div>

      <form class="stu-login__card" @submit.prevent="onLogin">
        <label class="stu-field">
          <span class="stu-field__label">账号</span>
          <input
            v-model="account"
            class="stu-input"
            type="text"
            inputmode="text"
            autocomplete="username"
            placeholder="请输入账号，如 s1001"
            data-testid="account"
          />
        </label>

        <label class="stu-field">
          <span class="stu-field__label">密码</span>
          <input
            v-model="password"
            class="stu-input"
            type="password"
            autocomplete="current-"password
            placeholder="请输入密码"
            data-testid="password"
          />
        </label>

        <p v-if="error" class="stu-error" data-testid="login-error">{{ error }}</p>

        <button class="stu-submit" type="submit" :disabled="loading" data-testid="login-btn">
          {{ loading ? '登录中…' : '登 录' }}
        </button>
      </form>

      <p class="stu-login__hint">本入口仅限文明礼仪监督员账号登录</p>
      <p class="stu-login__hint">老师请使用教师端（<a href="/login">点此</a>）</p>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: false })
useHead({ title: '德育监督 · 学生端登录' })

const { login } = useAuth()
const account = ref('')
const password = ref('')
const error = ref('')
const loading = ref(false)

async function onLogin() {
  error.value = ''
  if (!account.value.trim()) { error.value = '请输入账号'; return }
  if (!password.value) { error.value = '请输入密码'; return }
  loading.value = true
  try {
    const u = await login(account.value.trim(), password.value, 'student')
    if (u.role !== 'student') {
      // 理论上后端已拦截，这里再兜底
      error.value = '本入口仅限文明礼仪监督员账号登录'
      return
    }
    // 用整页跳转（而非 SPA navigateTo）进入学生端：确保以「学生身份」全新引导应用，
    // 彻底规避同一浏览器里残留的教师端 SPA 状态/内存让守卫误判把学生弹回教师登录。
    if (import.meta.client) {
      window.location.assign('/student/record')
    } else {
      await navigateTo('/student/record')
    }
  } catch (e: any) {
    error.value = e?.data?.statusMessage || e?.statusMessage || e?.message || '登录失败'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.stu-login {
  min-height: 100vh;
  background: linear-gradient(160deg, #0f52c5 0%, #4147d1 100%);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 48px 20px calc(env(safe-area-inset-bottom) + 24px);
}
.stu-login__inner {
  width: 100%;
  max-width: 420px;
  display: flex;
  flex-direction: column;
  gap: 22px;
}
.stu-login__brand { display: flex; flex-direction: column; align-items: center; gap: 10px; margin-top: 24px; }
.stu-login__logo { border-radius: 20px; box-shadow: 0 10px 30px rgba(0,0,0,.25); }
.stu-login__title { font-size: 26px; font-weight: 800; color: #fff; margin: 0; }
.stu-login__sub { font-size: 13px; color: rgba(255,255,255,.82); margin: 0; }
.stu-login__card {
  background: #fff;
  border-radius: 18px;
  padding: 22px 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  box-shadow: 0 16px 40px rgba(0,0,0,.2);
}
.stu-field { display: flex; flex-direction: column; gap: 7px; }
.stu-field__label { font-size: 13px; font-weight: 600; color: #374151; }
.stu-input {
  width: 100%;
  box-sizing: border-box;
  height: 48px;
  padding: 0 14px;
  font-size: 16px;
  border: 1px solid #d7dae0;
  border-radius: 12px;
  background: #fff;
  color: #111827;
  outline: none;
  transition: border-color .15s, box-shadow .15s;
}
.stu-input:focus { border-color: #b91c1c; box-shadow: 0 0 0 3px rgba(185,28,28,.12); }
.stu-error { margin: 0; font-size: 13px; color: #dc2626; }
.stu-submit {
  height: 50px;
  border: 0;
  border-radius: 12px;
  background: #b91c1c;
  color: #fff;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 2px;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.stu-submit:active { transform: scale(.99); }
.stu-submit:disabled { opacity: .6; }
.stu-login__hint { text-align: center; font-size: 12px; color: rgba(255,255,255,.75); margin: 0; }
.stu-login__hint a { color: #fff; text-decoration: underline; }
</style>
