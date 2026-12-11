import type { FieldValue } from "../../shared/analysis"

// The user's fields from an LLM Assisted run, written out for the result's Your fields tab.

/** A value as the tab shows it; null when the page didn't say. */
export function fieldText(value: FieldValue): string | null {
  if (value === null) return null
  if (typeof value === "boolean") return value ? "Yes" : "No"
  if (Array.isArray(value)) return value.join("; ")
  return String(value)
}

/** The fields as JSON: { "price": "€8", ... }. */
export function fieldsJson(fields: Record<string, FieldValue>): string {
  return JSON.stringify(fields, null, 2)
}

/** The fields as CSV: one header row, one value row; lists joined with "; ", empty for null. */
export function fieldsCsv(fields: Record<string, FieldValue>): string {
  const keys = Object.keys(fields)
  const values = keys.map((k) => {
    const v = fields[k]!
    if (v === null) return ""
    if (Array.isArray(v)) return safeText(v.join("; "))
    return typeof v === "string" ? safeText(v) : String(v)
  })
  return `${keys.map(csvCell).join(",")}\r\n${values.map(csvCell).join(",")}\r\n`
}

function csvCell(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

// Text from a web page that starts like a formula would run as one in a spreadsheet: keep it text.
function safeText(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
}
