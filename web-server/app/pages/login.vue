<template>
  <div class="min-h-screen flex items-center justify-center relative overflow-hidden bg-gray-50 dark:bg-gray-950 p-4">
    <!-- 极简背景：一排极淡的品牌色光晕，纯装饰 -->
    <div class="pointer-events-none absolute inset-0" aria-hidden="true">
      <div class="absolute -top-40 -left-32 size-96 rounded-full bg-primary-400/10 blur-3xl" />
      <div class="absolute -bottom-40 -right-32 size-96 rounded-full bg-secondary-400/10 blur-3xl" />
    </div>

    <div class="relative w-full max-w-sm space-y-6">
      <!-- 品牌标题 -->
      <div class="text-center">
        <div class="mx-auto mb-3 flex size-14 items-center justify-center">
          <AppLogo class="size-14" />
        </div>
        <h1 class="text-xl font-semibold tracking-tight text-highlighted">德育管理系统</h1>
        <p class="mt-1 text-sm text-muted">以班级为核心的德育评分管理</p>
      </div>

      <UCard class="shadow-lg shadow-gray-900/5 ring-1 ring-gray-200/70 dark:ring-gray-800/70">
        <form class="space-y-4" @submit.prevent="onLogin">
          <UFormField label="工号 / 登录账号">
            <UInput
              v-model="account"
              placeholder="请输入工号或登录账号"
              icon="i-lucide-user-round"
              size="lg"
              class="w-full"
              :disabled="!ready"
              data-testid="account"
            />
          </UFormField>
          <UFormField label="密码">
            <UInput
              v-model="password"
              type="password"
              placeholder="请输入密码"
              icon="i-lucide-lock-keyhole"
              size="lg"
              class="w-full"
              :disabled="!ready"
              data-testid="password"
            />
          </UFormField>

          <UAlert
            v-if="error"
            color="error"
            variant="soft"
            icon="i-lucide-circle-alert"
            :title="error"
            data-testid="login-error"
          />

          <UButton
            type="submit"
            block
            size="lg"
            icon="i-lucide-log-in"
            :disabled="!ready"
            :loading="loading"
            data-testid="login-btn"
          >登 录</UButton>
        </form>

        <template #footer>
          <UAlert
            color="neutral"
            variant="subtle"
            icon="i-lucide-info"
            title="演示账号"
            description="管理员 admin / admin123 · 年级主任 g1 / 123456（年级主任 g1~g6 对应一年级~六年级）"
            class="text-xs"
          />
        </template>
      </UCard>

      <p class="text-center text-xs text-muted">© 德育管理 · 校园行为规范评分平台</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { homeForRole } from '~/composables/useAuthUtils'

definePageMeta({ layout: false })

const { login } = useAuth()
const account = ref('')
const password = ref('')
const error = ref('')
const loading = ref(false)
const ready = ref(false)
onMounted(() => { ready.value = true })

async function onLogin() {
  if (!ready.value || loading.value) return
  error.value = ''
  if (!account.value || !password.value) {
    error.value = '请输入账号和密码'
    return
  }
  loading.value = true
  try {
    const user = await login(account.value.trim(), password.value)
    await navigateTo(homeForRole(user.role), { replace: true })
  } catch (e: any) {
    error.value = e?.data?.statusMessage || e?.statusMessage || e?.message || '登录失败'
  } finally {
    loading.value = false
  }
}
</script>
