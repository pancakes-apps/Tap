// Scraper settings: their shape, their defaults and how to check them.
// Shared by the server (which trusts nothing it receives) and the UI (which stores them).

export const WAIT_UNTIL = ["networkidle2", "networkidle0", "load", "domcontentloaded"] as const
export type WaitUntil = (typeof WAIT_UNTIL)[number]

export const RESOURCE_TYPES = ["image", "font", "media", "stylesheet"] as const
export type ResourceType = (typeof RESOURCE_TYPES)[number]

export const HEADING_STYLES = ["setext", "atx"] as const
export const BULLET_MARKERS = ["*", "-", "+"] as const
export const CODE_BLOCK_STYLES = ["indented", "fenced"] as const

export interface ScrapeSettings {
  /** When Chrome counts the page as loaded. */
  waitUntil: WaitUntil
  /** How long to wait for the page, in seconds. */
  timeoutSeconds: number
  /** Run the page's own scripts (many sites need them to show their content). */
  javaScript: boolean
  /** Resource types Chrome doesn't download. */
  skipResources: ResourceType[]
  /** HTML tags removed before converting. */
  removeTags: string[]
  /** Sent as the browser's User-Agent. Empty means Chrome's own. */
  userAgent: string
  markdown: {
    headingStyle: (typeof HEADING_STYLES)[number]
    bulletListMarker: (typeof BULLET_MARKERS)[number]
    codeBlockStyle: (typeof CODE_BLOCK_STYLES)[number]
  }
}

// The defaults are exactly how Tap scraped before settings existed.
export const DEFAULT_SETTINGS: ScrapeSettings = {
  waitUntil: "networkidle2",
  timeoutSeconds: 30,
  javaScript: true,
  skipResources: ["image", "font", "media"],
  removeTags: ["style", "script", "link", "svg", "img", "iframe", "meta", "noscript", "head", "video", "source", "image"],
  userAgent: "",
  markdown: {
    headingStyle: "setext",
    bulletListMarker: "*",
    codeBlockStyle: "indented",
  },
}

export const TIMEOUT_RANGE = { min: 5, max: 120 } as const
export const MAX_TAGS = 50
export const MAX_USER_AGENT_LENGTH = 300
/** A plain tag name: letters, digits and dashes, starting with a letter. */
export const TAG_PATTERN = /^[a-z][a-z0-9-]{0,31}$/

export function defaultSettings(): ScrapeSettings {
  return structuredClone(DEFAULT_SETTINGS)
}

export class SettingsError extends Error {}

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (list as readonly string[]).includes(value)

/**
 * Turns untrusted input into complete settings. Missing fields take their default;
 * a field that is present but wrong throws a SettingsError with a message for people.
 */
export function parseSettings(input: unknown): ScrapeSettings {
  if (input === undefined || input === null) return defaultSettings()
  if (typeof input !== "object" || Array.isArray(input)) throw new SettingsError("Settings must be an object.")
  const raw = input as Record<string, unknown>
  const s = defaultSettings()

  if (raw.waitUntil !== undefined) {
    if (!isOneOf(WAIT_UNTIL, raw.waitUntil)) throw new SettingsError("Pick when the page counts as loaded from the list.")
    s.waitUntil = raw.waitUntil
  }

  if (raw.timeoutSeconds !== undefined) {
    const t = raw.timeoutSeconds
    if (typeof t !== "number" || !Number.isInteger(t) || t < TIMEOUT_RANGE.min || t > TIMEOUT_RANGE.max) {
      throw new SettingsError(`The timeout must be a whole number from ${TIMEOUT_RANGE.min} to ${TIMEOUT_RANGE.max} seconds.`)
    }
    s.timeoutSeconds = t
  }

  if (raw.javaScript !== undefined) {
    if (typeof raw.javaScript !== "boolean") throw new SettingsError("JavaScript must be on or off.")
    s.javaScript = raw.javaScript
  }

  if (raw.skipResources !== undefined) {
    if (!Array.isArray(raw.skipResources) || !raw.skipResources.every((r) => isOneOf(RESOURCE_TYPES, r))) {
      throw new SettingsError("Skipped downloads can only be images, fonts, media or stylesheets.")
    }
    s.skipResources = [...new Set(raw.skipResources as ResourceType[])]
  }

  if (raw.removeTags !== undefined) {
    if (!Array.isArray(raw.removeTags) || raw.removeTags.length > MAX_TAGS) {
      throw new SettingsError(`List up to ${MAX_TAGS} tags to remove.`)
    }
    const tags = raw.removeTags.map((t) => (typeof t === "string" ? t.trim().toLowerCase() : ""))
    const bad = tags.find((t) => !TAG_PATTERN.test(t))
    if (bad !== undefined) throw new SettingsError(`"${bad}" isn't a tag name. Use names like script or nav.`)
    s.removeTags = [...new Set(tags)]
  }

  if (raw.userAgent !== undefined) {
    const ua = raw.userAgent
    // printable ASCII only: it becomes an HTTP header
    if (typeof ua !== "string" || ua.length > MAX_USER_AGENT_LENGTH || !/^[\x20-\x7E]*$/.test(ua)) {
      throw new SettingsError(`The user agent must be plain text, up to ${MAX_USER_AGENT_LENGTH} characters.`)
    }
    s.userAgent = ua.trim()
  }

  if (raw.markdown !== undefined) {
    if (typeof raw.markdown !== "object" || raw.markdown === null) throw new SettingsError("Markdown settings must be an object.")
    const md = raw.markdown as Record<string, unknown>
    if (md.headingStyle !== undefined) {
      if (!isOneOf(HEADING_STYLES, md.headingStyle)) throw new SettingsError("Pick a heading style from the list.")
      s.markdown.headingStyle = md.headingStyle
    }
    if (md.bulletListMarker !== undefined) {
      if (!isOneOf(BULLET_MARKERS, md.bulletListMarker)) throw new SettingsError("Pick a bullet from the list.")
      s.markdown.bulletListMarker = md.bulletListMarker
    }
    if (md.codeBlockStyle !== undefined) {
      if (!isOneOf(CODE_BLOCK_STYLES, md.codeBlockStyle)) throw new SettingsError("Pick a code block style from the list.")
      s.markdown.codeBlockStyle = md.codeBlockStyle
    }
  }

  return s
}
