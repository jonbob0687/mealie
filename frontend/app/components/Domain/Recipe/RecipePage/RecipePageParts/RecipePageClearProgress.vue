<template>
  <BaseButton
    minor
    color="primary"
    @click="emit('clear-progress')"
  >
    <template #icon>
      {{ $globals.icons.refresh }}
    </template>
    {{ $t("recipe.clear-progress") }}
  </BaseButton>
</template>

<script setup lang="ts">
const emit = defineEmits<{
  "clear-progress": [];
}>();
</script>
