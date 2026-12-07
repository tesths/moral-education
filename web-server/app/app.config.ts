export default defineAppConfig({
  ui: {
    // 主色调：深红（学校主题色，详见 assets/css/main.css 中的 --ui-color-primary-* 覆盖）。
    // Nuxt UI 4 的 primary 通过 --ui-color-primary-* 语义变量取色，这里选用的名称只要存在对应色板即可，
    // 实际色值由 main.css 的变量覆盖决定。
    colors: {
      primary: 'red',
      secondary: 'slate',
      success: 'green',
      info: 'blue',
      warning: 'amber',
      error: 'red',
      neutral: 'slate',
    },
  },
})
