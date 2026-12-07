<template>
  <svg
    viewBox="0 0 48 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    role="img"
    aria-label="德育管理系统"
    class="shrink-0"
  >
    <!-- 圆角方形底板：品牌靛蓝渐变 -->
    <defs>
      <linearGradient id="deyu-logo-bg" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
        <stop stop-color="var(--ui-primary, #4f46e5)" />
        <stop offset="1" stop-color="var(--ui-secondary, #2563eb)" />
      </linearGradient>
    </defs>

    <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#deyu-logo-bg)" />

    <!-- 打开的书本（白色） -->
    <path
      d="M12.5 16.5c3.8-1.7 7.6-1.7 11.1 0v16.2c-3.5-1.6-7.3-1.6-11.1 0V16.5Z"
      fill="#fff"
      fill-opacity="0.96"
    />
    <path
      d="M35.5 16.5c-3.8-1.7-7.6-1.7-11.1 0v16.2c3.5-1.6 7.3-1.6 11.1 0V16.5Z"
      fill="#fff"
      fill-opacity="0.82"
    />
    <!-- 书脊 -->
    <path d="M24 16.9v15.6" stroke="#fff" stroke-opacity="0.55" stroke-width="1.2" stroke-linecap="round" />

    <!-- 上方星芒（点睛） -->
    <path
      d="M24 7.2l1.17 2.9 3.13.27-2.37 2.06.71 3.05L24 13.8l-2.64 1.68.71-3.05-2.37-2.06 3.13-.27L24 7.2Z"
      fill="#fde68a"
    />
  </svg>
</template>

<script setup lang="ts">
// 德育管理系统品牌 Logo：靛蓝渐变圆角板 + 打开的书本 + 星芒
// 颜色引用 --ui-primary / --ui-secondary，随主题自动适配
</script>
