import { defineStore } from "pinia"
import { ref, computed } from "vue"
import { defaultSettings, parseSettings, DEFAULT_SETTINGS, type ScrapeSettings } from "../../../shared/scrape-settings"
import { defaultLlmSettings, parseLlmSettings, DEFAULT_LLM_SETTINGS, type LlmSettings } from "../../../shared/llm-settings"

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

/** The scraper and LLM settings, saved in this browser. Sent with every scrape (the LLM ones with LLM runs). */
export const useSettingsStore = defineStore(
  "settings",
  () => {
    const settings = ref<ScrapeSettings>(defaultSettings())
    const llm = ref<LlmChoice>(defaultLlm())
    /** How the model runs, what it gives back and the user's own fields (Settings, LLM Assisted). */
    const llmSettings = ref<LlmSettings>(defaultLlmSettings())
    /** A Hugging Face token typed in for a gated model. Kept in memory only: never saved (see `pick`). */
    const hfToken = ref("")

    // The settings' two parts. Turning LLM mode on and picking a model happen on the start screen, not here.
    const isScrapingDefault = computed(() => JSON.stringify(settings.value) === JSON.stringify(DEFAULT_SETTINGS))
    const isLlmDefault = computed(() => JSON.stringify(llmSettings.value) === JSON.stringify(DEFAULT_LLM_SETTINGS))
    /** Both parts as they come: the settings button's "changed" dot. */
    const isDefault = computed(() => isScrapingDefault.value && isLlmDefault.value)

    function resetScraping() {
      settings.value = defaultSettings()
    }

    function resetLlm() {
      llmSettings.value = defaultLlmSettings()
    }

    return { settings, llm, llmSettings, hfToken, isScrapingDefault, isLlmDefault, isDefault, resetScraping, resetLlm }
  },
  {
    persist: {
      key: "tap:settings",
      // Saved in local storage. Never add hfToken here.
      pick: ["settings", "llm", "llmSettings"],
      // Saved settings may come from an older version of Tap, or be edited by hand:
      // keep what is still valid and fall back to the defaults for the rest.
      afterHydrate({ store }) {
        try {
          store.settings = parseSettings(store.settings)
        } catch {
          store.settings = defaultSettings()
        }
        store.llm = parseLlm(store.llm)
        try {
          store.llmSettings = parseLlmSettings(store.llmSettings)
        } catch {
          store.llmSettings = defaultLlmSettings()
        }
      },
    },
  },
)
