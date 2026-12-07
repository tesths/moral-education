<template>
  <StudentRecord v-if="user?.role === 'student'" />
  <StaffRecord v-else />
</template>

<script setup lang="ts">
const { user } = useAuth()
</script>
