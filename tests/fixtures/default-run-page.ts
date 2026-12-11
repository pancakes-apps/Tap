// The page and model answers behind default-run.json: a record of the prompts and
// results Tap gave before LLM settings existed (ticket 09). Don't change either file:
// tests/llm-settings.test.ts checks that default settings still give exactly these.

/** 700 lines: three sections at the default 300 lines, with links and an image to strip. */
export const FIXTURE_PAGE = Array.from({ length: 700 }, (_, i) => {
  const n = i + 1
  if (n % 50 === 0) return `See [the menu](https://example.com/menu/${n}) and ![a stack](/img/${n}.png).`
  if (n % 7 === 0) return ""
  return `Line ${n}: pancakes cost €${(n % 12) + 4}.`
}).join("\n")

const ANSWERS = [
  { summary: "The breakfast menu.", key_points: ["Pancakes come in stacks", "Open from 8am"], facts: [{ label: "Pancakes", value: "€8" }, { label: "Opens", value: "8am" }] },
  { summary: "The lunch menu.", key_points: ["open from 8am", "Soup changes daily"], facts: [{ label: "pancakes", value: "€8" }, { label: "Soup", value: "€6" }] },
  { summary: "The footer.", key_points: ["Call ahead"], facts: [{ label: "Phone", value: "555 0100" }] },
]

export function fixtureAnswer(index: number): string {
  return JSON.stringify(ANSWERS[index])
}
