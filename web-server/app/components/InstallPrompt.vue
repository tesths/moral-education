<template>
  <!-- 安装到桌面引导：仅在可安装且未安装且未关闭时显示 -->
  <Teleport to="body">
    <Transition name="pwa-slide">
      <div
        v-if="show && visible"
        class="pwa-install"
        role="dialog"
        aria-label="安装到桌面"
      >
        <div class="pwa-install__inner">
          <img class="pwa-install__icon" src="/icons/icon-96.png" alt="" width="40" height="40" />
          <div class="pwa-install__text">
            <p class="pwa-install__title">把「{{ appName }}」装到桌面</p>
            <p class="pwa-install__desc">
              <template v-if="isInAppBrowser">
                当前在 <b>微信/QQ 等内置浏览器</b> 中，无法直接安装。请点右上角 <b>「…」→ 在浏览器打开</b>，再用系统浏览器安装。
              </template>
              <template v-else-if="displayPlatform === 'ios'">
                点击下方 <b>Safari 分享</b> 按钮 → 选择 <b>「添加到主屏幕」</b>，以后像 App 一样一键打开。
              </template>
              <template v-else-if="!canPrompt">
                在浏览器右上角菜单选择 <b>「安装应用 / 添加到主屏幕」</b>，以后从桌面图标直接打开。
              </template>
              <template v-else>
                安装后从桌面图标直接打开，全屏无地址栏，打开更快。
              </template>
            </p>
          </div>

          <div class="pwa-install__actions">
            <!-- Android / 桌面 Chrome：原生安装按钮 -->
            <button
              v-if="!isInAppBrowser && canPrompt && displayPlatform !== 'ios'"
              class="pwa-install__btn pwa-install__btn--primary"
              type="button"
              @click="onInstall"
            >
              立即安装
            </button>
            <!-- iOS：展示分享图标指引（无法代码触发，只能图文 + 高亮箭头） -->
            <span v-else-if="!isInAppBrowser && displayPlatform === 'ios'" class="pwa-install__ios-tip" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>
              <span>分享 → 添加到主屏幕</span>
            </span>
            <!-- 内置浏览器：提示用浏览器打开 -->
            <span v-else-if="isInAppBrowser" class="pwa-install__ios-tip" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg>
              <span>右上角 … → 在浏览器打开</span>
            </span>
            <!-- Android 但未拿到原生 prompt（如某些浏览器）：给菜单指引 -->
            <span v-else class="pwa-install__ios-tip" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
              <span>菜单 → 安装应用</span>
            </span>

            <button
              class="pwa-install__btn pwa-install__btn--ghost"
              type="button"
              @click="onDismiss"
            >
              以后再说
            </button>
          </div>

          <button class="pwa-install__close" type="button" aria-label="关闭" @click="onDismiss">×</button>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, watch, onMounted, computed } from 'vue'
import { usePwaInstall } from '~/composables/usePwaInstall'

const { shouldShow, canPrompt, platform, displayPlatform, isInAppBrowser, promptInstall } = usePwaInstall()

// 只在登录页、工作台首页、学生端页面提示，避免在录入/查询等操作页打扰
const route = useRoute()
const onEligiblePage = computed(() =>
  route.path === '/' ||
  route.path === '/login' ||
  route.path === '/student' ||
  route.path.startsWith('/student/'),
)
// 学生端页面显示「德育监督」品牌，其余显示「德育教师端」
const appName = computed(() =>
  route.path === '/student' || route.path.startsWith('/student/') ? '德育监督' : '德育教师端',
)
const show = computed(() => shouldShow.value && onEligiblePage.value)

// 稍延迟出现，避免与首屏加载抢注意力
const visible = ref(false)
onMounted(() => {
  setTimeout(() => (visible.value = true), 1200)
})
// 条件具备时再弹一次
watch(show, (v) => {
  if (v) setTimeout(() => (visible.value = true), 800)
})

async function onInstall() {
  const r = await promptInstall()
  if (r === 'accepted' || r === 'unavailable') visible.value = false
}

function onDismiss() {
  // 「以后再说」只关闭当次；未安装的用户下次进入会再次提示（不写长期记忆）
  visible.value = false
}
</script>

<style scoped>
.pwa-install {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 9998;
  padding: 12px;
  padding-bottom: calc(12px + env(safe-area-inset-bottom));
  pointer-events: none;
}
.pwa-install__inner {
  pointer-events: auto;
  position: relative;
  max-width: 560px;
  margin: 0 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  background: #fff;
  color: #1f2937;
  border-radius: 16px;
  padding: 14px 16px 14px 14px;
  box-shadow: 0 12px 40px rgba(15, 23, 42, 0.22), 0 2px 8px rgba(15, 23, 42, 0.12);
  border: 1px solid rgba(0, 0, 0, 0.06);
}
.pwa-install__icon {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  flex-shrink: 0;
}
.pwa-install__text {
  flex: 1 1 180px;
  min-width: 0;
}
.pwa-install__title {
  margin: 0 0 2px;
  font-size: 15px;
  font-weight: 700;
  color: #111827;
}
.pwa-install__desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.45;
  color: #6b7280;
}
.pwa-install__desc b { color: #b91c1c; }
.pwa-install__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.pwa-install__btn {
  appearance: none;
  border: 0;
  cursor: pointer;
  font-size: 14px;
  font-weight: 600;
  padding: 0 18px;
  min-height: 40px;
  border-radius: 999px;
  -webkit-tap-highlight-color: transparent;
}
.pwa-install__btn--primary {
  background: #b91c1c;
  color: #fff;
}
.pwa-install__btn--primary:active { transform: scale(0.97); }
.pwa-install__btn--ghost {
  background: #f3f4f6;
  color: #4b5563;
}
.pwa-install__ios-tip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: #0f52c5;
  background: #eff4ff;
  padding: 9px 14px;
  border-radius: 999px;
}
.pwa-install__close {
  position: absolute;
  top: 6px;
  right: 8px;
  width: 28px;
  height: 28px;
  border: 0;
  background: transparent;
  color: #9ca3af;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
  border-radius: 8px;
}
.pwa-install__close:active { background: #f3f4f6; }

.pwa-slide-enter-active,
.pwa-slide-leave-active {
  transition: transform 0.32s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.32s ease;
}
.pwa-slide-enter-from,
.pwa-slide-leave-to {
  transform: translateY(120%);
  opacity: 0;
}

@media (min-width: 640px) {
  .pwa-install {
    padding-bottom: 16px;
  }
}
</style>
