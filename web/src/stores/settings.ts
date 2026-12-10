import { defineStore } from "pinia"
import { ref, computed } from "vue"
import { defaultSettings, parseSettings, DEFAULT_SETTINGS, type ScrapeSettings } from "../../../shared/scrape-settings"

/** The scraper settings, saved in this browser. Sent with every scrape. */
export const useSettingsStore = defineStore(
  "settings",
  () => {
    const settings = ref<ScrapeSettings>(defaultSettings())

    const isDefault = computed(() => JSON.stringify(settings.value) === JSON.stringify(DEFAULT_SETTINGS))

    function reset() {
      settings.value = defaultSettings()
    }

    return { settings, isDefault, reset }
  },
  {
    persist: {
      key: "tap:settings",
      // Saved settings may come from an older version of Tap, or be edited by hand:
      // keep what is still valid and fall back to the defaults for the rest.
      afterHydrate({ store }) {
        try {
          store.settings = parseSettings(store.settings)
        } catch {
          store.settings = defaultSettings()
        }
      },
    },
  },
)
