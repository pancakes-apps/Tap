import { defineStore } from "pinia"
import { ref, computed } from "vue"
import { defaultSettings, parseSettings, DEFAULT_SETTINGS, type ScrapeSettings } from "../../../shared/scrape-settings"

/** LLM Assisted mode: whether it's on, and the model and size picked for it. */
export interface LlmChoice {
  enabled: boolean
  /** Hugging Face model name, e.g. "Qwen/Qwen2.5-0.5B-Instruct-GGUF"; "" for none yet. */
  model: string
  /** File name of the chosen size (quant) in that model; "" for none yet. */
  quantFile: string
}

const defaultLlm = (): LlmChoice => ({ enabled: false, model: "", quantFile: "" })

/** Keeps the saved choice if it has the right shape, otherwise starts over. */
function parseLlm(saved: unknown): LlmChoice {
  const s = saved as Partial<LlmChoice> | null
  if (typeof s?.enabled !== "boolean" || typeof s.model !== "string" || typeof s.quantFile !== "string") {
    return defaultLlm()
  }
  return { enabled: s.enabled, model: s.model.slice(0, 200), quantFile: s.quantFile.slice(0, 300) }
}

/** The scraper settings, saved in this browser. Sent with every scrape. */
export const useSettingsStore = defineStore(
  "settings",
  () => {
    const settings = ref<ScrapeSettings>(defaultSettings())
    const llm = ref<LlmChoice>(defaultLlm())
    /** A Hugging Face token typed in for a gated model. Kept in memory only: never saved (see `pick`). */
    const hfToken = ref("")

    // Only the scraper settings: LLM mode is switched on the start screen, not here.
    const isDefault = computed(() => JSON.stringify(settings.value) === JSON.stringify(DEFAULT_SETTINGS))

    function reset() {
      settings.value = defaultSettings()
    }

    return { settings, llm, hfToken, isDefault, reset }
  },
  {
    persist: {
      key: "tap:settings",
      // Saved in local storage. Never add hfToken here.
      pick: ["settings", "llm"],
      // Saved settings may come from an older version of Tap, or be edited by hand:
      // keep what is still valid and fall back to the defaults for the rest.
      afterHydrate({ store }) {
        try {
          store.settings = parseSettings(store.settings)
        } catch {
          store.settings = defaultSettings()
        }
        store.llm = parseLlm(store.llm)
      },
    },
  },
)
