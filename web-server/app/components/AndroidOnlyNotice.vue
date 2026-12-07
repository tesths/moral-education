<template>
  <main class="min-h-screen flex items-center justify-center bg-gray-50 p-4 dark:bg-gray-950">
    <section class="w-full max-w-md space-y-4 text-center">
      <AppLogo class="mx-auto size-14" />
      <h1 class="text-xl font-semibold text-highlighted">学生端请使用安卓客户端</h1>
      <p class="text-sm leading-6 text-muted">
        网页学生端已停止使用。文明礼仪监督员请安装「德育监督」Android 客户端并使用原账号登录。
        如需安装包，请联系学校管理员。
      </p>
      <UButton to="/login" variant="outline">教师端登录</UButton>
    </section>
  </main>
</template>
