<script setup lang="ts">
import { onMounted, useTemplateRef } from "vue"

defineProps<{ error: string }>()
const emit = defineEmits<{ submit: [] }>()
const url = defineModel<string>({ required: true })

const input = useTemplateRef("input")
onMounted(() => input.value?.focus())
</script>

<template>
  <div class="space-y-8">
    <h2 class="text-3xl">Simply paste a link and we'll take it from there (;</h2>
    <form class="flex items-center justify-center gap-4" @submit.prevent="emit('submit')">
      <label for="link" class="sr-only">Website URL</label>
      <input
        id="link"
        ref="input"
        v-model="url"
        type="url"
        name="link"
        required
        class="border-b-2 text-base px-2 py-3 inline-block w-3/4 outline-0 focus-visible:border-black"
        placeholder="https://example.com"
      >
      <button
        type="submit"
        aria-label="Scrape"
        class="block transition duration-300 text-3xl pt-2 text-black/50 hover:text-black hover:scale-105 cursor-pointer"
      >-></button>
    </form>
    <p v-if="error" class="text-center text-sm text-red-700" role="alert">{{ error }}</p>
  </div>
</template>
