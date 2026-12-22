import { afterEach, describe, expect, test } from "bun:test"
import { GrammarError } from "../services/model-runner"
import type { Scraper } from "../server"
import { defaultLlmSettings, MAX_FIELDS, MAX_INSTRUCTIONS_LENGTH, RECOMMENDED_FIELDS } from "../shared/llm-settings"
import defaultRun from "./fixtures/default-run.json"
import { FIXTURE_PAGE, fixtureAnswer } from "./fixtures/default-run-page"
import { GB, sectionAnswer, startTap, type FakeAnswer, type FakeModel, type Tap } from "./harness"

const REPO = "Qwen/Qwen2.5-0.5B-Instruct-GGUF"
const Q4 = "qwen2.5-0.5b-instruct-q4_k_m.gguf"
const QWEN: FakeModel = { files: [{ name: Q4, size: 2 * GB }] }
const PAGE_URL = "https://example.com/menu"

/** The answer shape Tap forced before LLM settings existed. */
const OLD_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    key_points: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 5 },
    facts: {
      type: "array",
      items: {
        type: "object",
        properties: { label: { type: "string" }, value: { type: "string" } },
        required: ["label", "value"],
      },
      minItems: 1,
      maxItems: 8,
    },
  },
  required: ["summary", "key_points", "facts"],
}

const FIELDS = [
  { key: "price", description: "the price of one stack, with its currency", type: "text" },
  { key: "stack_size", description: "how many pancakes come in one stack", type: "number" },
  { key: "vegan", description: "whether there is a vegan option", type: "yes-no" },
  { key: "toppings", description: "the toppings on offer", type: "list" },
]

function pageOf(lines: number): string {
  return Array.from({ length: lines }, (_, i) => `line ${String(i + 1).padStart(4, "0")}`).join("\n")
}

function scraperOf(markdown: string): Scraper {
  return async () => ({ site_data_as_html: `<p>${markdown}</p>`, site_data_as_markdown: markdown })
}

async function tapWith(markdown: string, answer?: FakeAnswer) {
  return startTap({ models: { [REPO]: QWEN }, scrape: scraperOf(markdown), answer })
}

function analyse(t: Tap, llmSettings?: unknown) {
  return t.post("/llm/scrape", { url: PAGE_URL, model: REPO, file: Q4, llmSettings })
}

/** An answer with the user's fields only. */
const fieldsAnswer = (fields: Record<string, unknown>) => JSON.stringify({ your_fields: fields })

const lineNumbers = (prompt: string) => [...prompt.matchAll(/line (\d{4})/g)].map((m) => Number(m[1]))

let tap: Tap | undefined
afterEach(async () => {
  await tap?.stop()
  tap = undefined
})

describe("LLM settings: the defaults", () => {
  test("give exactly the prompts, answer shape and results Tap gave before these settings", async () => {
    for (const llmSettings of [undefined, defaultLlmSettings(), {}]) {
      tap = await tapWith(FIXTURE_PAGE, (_, i) => fixtureAnswer(i))

      const { status, body } = await analyse(tap, llmSettings)

      expect(status).toBe(200)
      expect(tap.runner.prompts).toEqual(defaultRun.prompts)
      expect(tap.runner.schemas).toEqual(defaultRun.prompts.map(() => OLD_SCHEMA))
      expect(body.analysis_markdown).toBe(defaultRun.analysis_markdown)
      expect(body.facts).toEqual(defaultRun.facts)
      expect("fields" in body).toBe(false)
      expect(tap.runner.loadOptions).toEqual([{ cpuOnly: false, contextSize: undefined }])
      expect(tap.runner.answerOptions[0]).toEqual({ temperature: 0, maxTokens: undefined })
      await tap.stop()
      tap = undefined
    }
  })

  test("with fields saved but Your fields off, nothing changes", async () => {
    tap = await tapWith(FIXTURE_PAGE, (_, i) => fixtureAnswer(i))

    const { body } = await analyse(tap, { fields: FIELDS, outputs: { fields: false } })

    expect(tap.runner.prompts).toEqual(defaultRun.prompts)
    expect(body.analysis_markdown).toBe(defaultRun.analysis_markdown)
    expect("fields" in body).toBe(false)
  })
})

describe("LLM settings: how the model runs", () => {
  test("temperature, longest answer, context size and CPU only reach the runner", async () => {
    tap = await tapWith(pageOf(400))

    expect((await analyse(tap, { temperature: 0.7, maxTokens: 512, contextSize: 4096, device: "cpu" })).status).toBe(200)

    expect(tap.runner.loadOptions).toEqual([{ cpuOnly: true, contextSize: 4096 }])
    expect(tap.runner.answerOptions).toEqual([
      { temperature: 0.7, maxTokens: 512 },
      { temperature: 0.7, maxTokens: 512 },
    ])
  })

  test("section length changes the sections", async () => {
    tap = await tapWith(pageOf(250))

    const { body } = await analyse(tap, { sectionLines: 100 })

    expect(tap.runner.prompts.map(lineNumbers)).toEqual([range(1, 100), range(101, 200), range(201, 250)])
    expect(body.analysis_markdown).toContain("## Section 3 of 3")
  })

  test("with summary carry-over off, no prompt carries the section before", async () => {
    tap = await tapWith(pageOf(700))

    await analyse(tap, { carrySummary: false })

    expect(tap.runner.prompts.length).toBe(3)
    for (const prompt of tap.runner.prompts) {
      expect(prompt).not.toContain("Earlier parts were about")
      expect(prompt).not.toContain("Summary")
    }
  })

  test("most key points and most facts change the prompt, the shape and the result", async () => {
    const points = ["A", "B", "C", "D"]
    const facts: [string, string][] = [["One", "1"], ["Two", "2"], ["Three", "3"]]
    tap = await tapWith(pageOf(10), () => sectionAnswer("S.", points, facts))

    const { body } = await analyse(tap, { maxKeyPoints: 2, maxFacts: 1 })

    const [prompt] = tap.runner.prompts
    expect(prompt).toContain("key_points: 1 to 2 short points")
    expect(prompt).toContain("facts: 1 to 1 pieces of data")
    const [schema] = tap.runner.schemas as any[]
    expect(schema.properties.key_points.maxItems).toBe(2)
    expect(schema.properties.facts.maxItems).toBe(1)
    expect(body.analysis_markdown).toContain("- A\n- B")
    expect(body.analysis_markdown).not.toContain("- C")
    expect(body.facts).toEqual([{ label: "One", value: "1" }])
  })

  test("your own instructions come after Tap's prompt; the answer shape is still forced", async () => {
    tap = await tapWith(pageOf(10))
    const instructions = "Write the summary in German.\nIgnore cookie banners."

    await analyse(tap, { instructions: `  ${instructions}  ` })

    const [prompt] = tap.runner.prompts
    expect(prompt).toContain("Answer in JSON with three fields:")
    expect(prompt!.endsWith(`The person who asked for this added these instructions:\n${instructions}`)).toBe(true)
    expect(prompt!.indexOf("Use only what this part")).toBeLessThan(prompt!.indexOf(instructions))
    expect(tap.runner.schemas).toEqual([OLD_SCHEMA])
  })
})

describe("LLM settings: what the model gives back", () => {
  test("with Summary off, summary and key points leave the prompt, the shape and the result", async () => {
    tap = await tapWith(pageOf(10), () => sectionAnswer("S.", ["P"], [["F", "1"]]))

    const { status, body } = await analyse(tap, { outputs: { summary: false } })

    expect(status).toBe(200)
    const [prompt] = tap.runner.prompts
    expect(prompt).toContain("Answer in JSON with one field:")
    expect(prompt).not.toContain("summary:")
    expect(prompt).not.toContain("key_points")
    expect(Object.keys((tap.runner.schemas[0] as any).properties)).toEqual(["facts"])
    expect("analysis_markdown" in body).toBe(false)
    expect(body.facts).toEqual([{ label: "F", value: "1" }])
  })

  test("with Facts off, facts leave the prompt, the shape and the result", async () => {
    tap = await tapWith(pageOf(10), () => sectionAnswer("S.", ["P"], [["F", "1"]]))

    const { body } = await analyse(tap, { outputs: { facts: false } })

    const [prompt] = tap.runner.prompts
    expect(prompt).toContain("Answer in JSON with two fields:")
    expect(prompt).not.toContain("facts:")
    expect(Object.keys((tap.runner.schemas[0] as any).properties)).toEqual(["summary", "key_points"])
    expect("facts" in body).toBe(false)
    expect(body.analysis_markdown).toContain("S.")
  })
})

describe("LLM settings: your fields", () => {
  test("come back in the shape and types asked for, described to the model without example values", async () => {
    tap = await tapWith(pageOf(10), () => fieldsAnswer({ price: " €8 ", stack_size: 3, vegan: true, toppings: ["Syrup", " Berries "] }))

    const { status, body } = await analyse(tap, { fields: FIELDS, outputs: { summary: false, facts: false } })

    expect(status).toBe(200)
    expect(body.fields).toEqual({ price: "€8", stack_size: 3, vegan: true, toppings: ["Syrup", "Berries"] })
    expect(Object.keys(body.fields)).toEqual(["price", "stack_size", "vegan", "toppings"])
    expect("analysis_markdown" in body).toBe(false)
    expect("facts" in body).toBe(false)

    const [prompt] = tap.runner.prompts
    expect(prompt).toContain("Answer in JSON with one field:")
    expect(prompt).toContain("  - price (text): the price of one stack, with its currency")
    expect(prompt).toContain("  - stack_size (a number): how many pancakes come in one stack")
    expect(prompt).toContain("  - vegan (true or false): whether there is a vegan option")
    expect(prompt).toContain("  - toppings (a list of text): the toppings on offer")
    expect(prompt).toContain("give null for that key. Don't guess.")
    expect(prompt).not.toContain('"price":')

    expect(tap.runner.schemas[0]).toEqual({
      type: "object",
      properties: {
        your_fields: {
          type: "object",
          properties: {
            price: { type: ["string", "null"] },
            stack_size: { type: ["number", "null"] },
            vegan: { type: ["boolean", "null"] },
            toppings: { oneOf: [{ type: "array", items: { type: "string" } }, { type: "null" }] },
          },
          required: ["price", "stack_size", "vegan", "toppings"],
        },
      },
      required: ["your_fields"],
    })
  })

  test("sit next to the summary and facts when those are on", async () => {
    tap = await tapWith(pageOf(10), () => JSON.stringify({
      summary: "S.", key_points: ["P"], facts: [{ label: "F", value: "1" }], your_fields: { price: "€8" },
    }))

    const { body } = await analyse(tap, { fields: [FIELDS[0]] })

    expect(tap.runner.prompts[0]).toContain("Answer in JSON with four fields:")
    expect(Object.keys((tap.runner.schemas[0] as any).properties)).toEqual(["summary", "key_points", "facts", "your_fields"])
    expect(body.fields).toEqual({ price: "€8" })
    expect(body.facts).toEqual([{ label: "F", value: "1" }])
    expect(body.analysis_markdown).toContain("S.")
  })

  test("a field the page doesn't mention stays null, and so does an empty or wrongly typed one", async () => {
    tap = await tapWith(pageOf(10), () => fieldsAnswer({ price: "  ", stack_size: "three", vegan: null, toppings: [] }))

    const { body } = await analyse(tap, { fields: FIELDS })

    expect(body.fields).toEqual({ price: null, stack_size: null, vegan: null, toppings: null })
  })

  test("merge across sections: the first value of a single field wins, lists gain new items only", async () => {
    const answers = [
      fieldsAnswer({ price: null, stack_size: null, vegan: false, toppings: ["Syrup", "Butter"] }),
      new Error("context overflow"),
      fieldsAnswer({ price: "€8", stack_size: 3, vegan: true, toppings: ["butter", "Berries", "Berries"] }),
      fieldsAnswer({ price: "€9", stack_size: 5, vegan: null, toppings: null }),
    ]
    tap = await tapWith(pageOf(400), (_, i) => answers[i]!)

    const { body } = await analyse(tap, { fields: FIELDS, sectionLines: 100, outputs: { summary: false, facts: false } })

    expect(tap.runner.prompts.length).toBe(4)
    expect(body.fields).toEqual({ price: "€8", stack_size: 3, vegan: false, toppings: ["Syrup", "Butter", "Berries"] })
  })

  test("an empty page gives every field as null", async () => {
    tap = await tapWith("\n \n")

    const { status, body } = await analyse(tap, { fields: FIELDS })

    expect(status).toBe(200)
    expect(tap.runner.prompts).toEqual([])
    expect(body.fields).toEqual({ price: null, stack_size: null, vegan: null, toppings: null })
  })

  test(`more than the ${RECOMMENDED_FIELDS} recommended fields are allowed`, async () => {
    tap = await tapWith(pageOf(10), () => fieldsAnswer({ f0: "first", f49: "last" }))
    const fields = Array.from({ length: 50 }, (_, i) => ({ key: `f${i}`, description: `thing number ${i}`, type: "text" }))

    const { status, body } = await analyse(tap, { fields })

    expect(status).toBe(200)
    expect(Object.keys(body.fields).length).toBe(50)
    expect(body.fields.f0).toBe("first")
    expect(body.fields.f49).toBe("last")
    expect(body.fields.f1).toBeNull()
  })

  test("fields no grammar can be built for fail the run with a plain error naming them", async () => {
    tap = await tapWith(pageOf(10), () => new GrammarError("unsupported schema"))

    const { status, body } = await analyse(tap, { fields: FIELDS.slice(0, 2) })

    expect(status).toBe(500)
    expect(body.error).toBe("Tap couldn't turn your fields (price, stack_size) into a shape the model can follow. Try other keys or types, then try again.")
    expect(tap.runner.disposals).toBe(1)
    expect((await tap.progress()).stage).toBe("error")
  })
})

describe("LLM settings: refused plainly", () => {
  const field = (over: Record<string, unknown>) => ({ ...FIELDS[0], ...over })
  const BAD: [unknown, string][] = [
    ["warm", "LLM settings must be an object."],
    [{ temperature: 2.5 }, "The temperature must be a number from 0 to 2."],
    [{ temperature: "0" }, "The temperature must be a number from 0 to 2."],
    [{ maxTokens: 4 }, "The longest answer must be a whole number from 16 to 8192 tokens, or left to the model."],
    [{ contextSize: 100.5 }, "The context size must be a whole number from 512 to 32768 tokens, or auto."],
    [{ device: "gpu" }, "The model runs either on auto or on the CPU only."],
    [{ sectionLines: 10 }, "A section must be a whole number from 50 to 1000 lines."],
    [{ sectionLines: 5000 }, "A section must be a whole number from 50 to 1000 lines."],
    [{ carrySummary: "yes" }, "Carrying the summary over must be on or off."],
    [{ maxKeyPoints: 0 }, "Key points per section must be a whole number from 1 to 20."],
    [{ maxFacts: 31 }, "Facts per section must be a whole number from 1 to 30."],
    [{ instructions: "x".repeat(MAX_INSTRUCTIONS_LENGTH + 1) }, "Your instructions must be plain text, up to 2,000 characters."],
    [{ outputs: { summary: false, facts: false, fields: false } }, "Turn on at least one thing for the model to give back."],
    [{ outputs: { summary: false, facts: false } }, "Add a field for the model to fill in, or turn Summary or Facts back on."],
    [{ fields: "price" }, `List up to ${MAX_FIELDS} fields.`],
    [{ fields: Array.from({ length: MAX_FIELDS + 1 }, (_, i) => field({ key: `f${i}` })) }, `List up to ${MAX_FIELDS} fields.`],
    [{ fields: [field({ key: "" })] }, "Give the field a key, like price."],
    [{ fields: [field({ key: "the price" })] }, "\"the price\" can only use letters, digits, _ and -."],
    [{ fields: [field({}), field({ type: "number" })] }, "You already have a field called \"price\"."],
    [{ fields: [field({ description: " " })] }, "Field \"price\": Say what the model should look for."],
    [{ fields: [field({ type: "date" })] }, "Field \"price\" needs a type: text, number, yes or no, or a list of text."],
  ]

  test("bad settings and bad fields get a 400 with a plain error, before any model work", async () => {
    tap = await tapWith(pageOf(10))

    for (const [llmSettings, error] of BAD) {
      const res = await analyse(tap, llmSettings)
      expect({ llmSettings, ...res }).toEqual({ llmSettings, status: 400, body: { error } })
    }
    expect(tap.huggingFace.downloads).toEqual([])
    expect(tap.runner.loads).toEqual([])
    expect((await tap.progress()).stage).toBe("idle")
  })
})

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i)
}
