import { defineStore } from "pinia"
import { ref } from "vue"

/**
 * The first-run tour. It opens once per browser; the footer opens it again.
 * Only `seenAt` is saved (in local storage), so the tour never reopens by itself.
 */
export const useOnboardingStore = defineStore(
  "onboarding",
  () => {
    /** When the tour was finished or skipped, as an ISO date. */
    const seenAt = ref<string | null>(null)
    const isOpen = ref(false)

    function open() {
      isOpen.value = true
    }

    function finish() {
      isOpen.value = false
      seenAt.value = new Date().toISOString()
    }

    return { seenAt, isOpen, open, finish }
  },
  {
    persist: { key: "tap:onboarding", pick: ["seenAt"] },
  },
)
