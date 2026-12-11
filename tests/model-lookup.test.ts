import { afterEach, describe, expect, test } from "bun:test"
import { RUNTIME_OVERHEAD_BYTES } from "../services/device"
import { devices, GB, startTap, unreachableUrl, type FakeModel, type Tap } from "./harness"

const REPO = "Qwen/Qwen2.5-0.5B-Instruct-GGUF"

// Five sizes, plus files that aren't models.
const QWEN: FakeModel = {
  files: [
    { name: ".gitattributes", size: 1_500 },
    { name: "README.md", size: 4_000 },
    { name: "qwen2.5-0.5b-instruct-q2_k.gguf", size: 1 * GB },
    { name: "qwen2.5-0.5b-instruct-q4_k_m.gguf", size: 2 * GB },
    { name: "qwen2.5-0.5b-instruct-q5_k_m.gguf", size: 3 * GB },
    { name: "qwen2.5-0.5b-instruct-q8_0.gguf", size: 5 * GB },
    { name: "qwen2.5-0.5b-instruct-fp16.gguf", size: 9 * GB },
  ],
}

let tap: Tap | undefined
afterEach(async () => {
  await tap?.stop()
  tap = undefined
})

describe("GET /llm/model-info", () => {
  test("a known model returns its quants with size, fit and downloaded flags, and a suggested quant", async () => {
    tap = await startTap({
      models: { [REPO]: QWEN },
      device: devices.gpu(5 * GB, 16 * GB),
      downloaded: [[REPO, "qwen2.5-0.5b-instruct-q4_k_m.gguf"]],
    })

    const { status, body } = await tap.lookup(REPO)

    expect(status).toBe(200)
    expect(body.exists).toBe(true)
    expect(body.gated).toBe(false)
    expect(body.tokenConfigured).toBe(false)
    expect(body.device).toEqual({ gpu: "metal", vramFree: 5 * GB, ramFree: 16 * GB })
    expect(body.quants).toEqual([
      { file: "qwen2.5-0.5b-instruct-q2_k.gguf", quant: "Q2_K", size: 1 * GB, fit: "gpu", downloaded: false },
      { file: "qwen2.5-0.5b-instruct-q4_k_m.gguf", quant: "Q4_K_M", size: 2 * GB, fit: "gpu", downloaded: true },
      { file: "qwen2.5-0.5b-instruct-q5_k_m.gguf", quant: "Q5_K_M", size: 3 * GB, fit: "gpu", downloaded: false },
      { file: "qwen2.5-0.5b-instruct-q8_0.gguf", quant: "Q8_0", size: 5 * GB, fit: "cpu", downloaded: false },
      { file: "qwen2.5-0.5b-instruct-fp16.gguf", quant: "FP16", size: 9 * GB, fit: "cpu", downloaded: false },
    ])
    expect(body.suggestedQuant).toBe("qwen2.5-0.5b-instruct-q4_k_m.gguf")
  })

  test("fit counts the runtime overhead on top of the file size", async () => {
    const size = 4 * GB
    tap = await startTap({
      models: { [REPO]: { files: [{ name: "m-Q4_K_M.gguf", size }] } },
      device: devices.gpu(size + RUNTIME_OVERHEAD_BYTES - 1, size + RUNTIME_OVERHEAD_BYTES),
    })

    const { body } = await tap.lookup(REPO)

    expect(body.quants[0].fit).toBe("cpu")
  })

  test("a file with no size is rated unknown", async () => {
    tap = await startTap({ models: { [REPO]: { files: [{ name: "m-Q4_K_M.gguf" }] } } })

    const { body } = await tap.lookup(REPO)

    expect(body.quants).toEqual([{ file: "m-Q4_K_M.gguf", quant: "Q4_K_M", fit: "unknown", downloaded: false }])
    expect(body.suggestedQuant).toBe("m-Q4_K_M.gguf")
  })

  test("files in a folder of the repo are looked up in the same folder of the store", async () => {
    const file = "Q4_K_M/model-Q4_K_M.gguf"
    tap = await startTap({
      models: { [REPO]: { files: [{ name: file, size: GB }] } },
      downloaded: [[REPO, file]],
    })

    const { body } = await tap.lookup(REPO)

    expect(body.quants[0]).toMatchObject({ file, quant: "Q4_K_M", downloaded: true })
  })

  describe("suggested quant", () => {
    test("on a GPU machine: the middle-sized quant that fits the GPU", async () => {
      // GPU takes q2, q4, q5 and q8 (up to 6.5 GB with the overhead).
      tap = await startTap({ models: { [REPO]: QWEN }, device: devices.gpu(6.5 * GB, 32 * GB) })

      const { body } = await tap.lookup(REPO)

      expect(body.quants.map((q: { fit: string }) => q.fit)).toEqual(["gpu", "gpu", "gpu", "gpu", "cpu"])
      expect(body.suggestedQuant).toBe("qwen2.5-0.5b-instruct-q4_k_m.gguf")
    })

    test("on a CPU-only machine: the middle-sized quant that fits in RAM", async () => {
      // RAM takes q2, q4 and q5 (up to 4.5 GB with the overhead).
      tap = await startTap({ models: { [REPO]: QWEN }, device: devices.cpuOnly(4.5 * GB) })

      const { body } = await tap.lookup(REPO)

      expect(body.device.gpu).toBe(false)
      expect(body.quants.map((q: { fit: string }) => q.fit)).toEqual(["cpu", "cpu", "cpu", "too-big", "too-big"])
      expect(body.suggestedQuant).toBe("qwen2.5-0.5b-instruct-q4_k_m.gguf")
    })

    test("on a GPU machine whose GPU takes nothing: the middle-sized quant that fits in RAM", async () => {
      tap = await startTap({ models: { [REPO]: QWEN }, device: devices.gpu(1 * GB, 4.5 * GB) })

      const { body } = await tap.lookup(REPO)

      expect(body.quants.every((q: { fit: string }) => q.fit !== "gpu")).toBe(true)
      expect(body.suggestedQuant).toBe("qwen2.5-0.5b-instruct-q4_k_m.gguf")
    })

    test("on a machine where nothing fits: the middle-sized quant of all of them", async () => {
      tap = await startTap({ models: { [REPO]: QWEN }, device: devices.cpuOnly(1 * GB) })

      const { body } = await tap.lookup(REPO)

      expect(body.quants.every((q: { fit: string }) => q.fit === "too-big")).toBe(true)
      expect(body.suggestedQuant).toBe("qwen2.5-0.5b-instruct-q5_k_m.gguf")
    })

    test("on a machine that can't run models at all: every size is too big, and the device says why", async () => {
      tap = await startTap({ models: { [REPO]: QWEN }, device: devices.noRuntime(64 * GB) })

      const { body } = await tap.lookup(REPO)

      expect(body.device.cannotRunModels).toBe(true)
      expect(body.quants.map((q: any) => q.fit)).toEqual(["too-big", "too-big", "too-big", "too-big", "too-big"])
    })
  })

  describe("gated models and the token", () => {
    test("a gated model reports gated, with no token configured", async () => {
      tap = await startTap({ models: { [REPO]: { ...QWEN, gated: "manual" } } })

      const { status, body } = await tap.lookup(REPO)

      expect(status).toBe(200)
      expect(body.gated).toBe(true)
      expect(body.tokenConfigured).toBe(false)
      expect(tap.huggingFace.authHeaders).toEqual([null])
    })

    test("a token in Tap's config is reported and sent to Hugging Face", async () => {
      tap = await startTap({ models: { [REPO]: { ...QWEN, gated: "auto" } }, hfToken: "hf_test" })

      const { body } = await tap.lookup(REPO)

      expect(body.gated).toBe(true)
      expect(body.tokenConfigured).toBe(true)
      expect(tap.huggingFace.authHeaders).toEqual(["Bearer hf_test"])
    })

    test("the token itself never comes back in the response", async () => {
      tap = await startTap({ models: { [REPO]: QWEN }, hfToken: "hf_secret" })

      const { body } = await tap.lookup(REPO)

      expect(JSON.stringify(body)).not.toContain("hf_secret")
    })
  })

  describe("errors", () => {
    test("a missing name", async () => {
      tap = await startTap()

      for (const query of ["/llm/model-info", "/llm/model-info?name=", "/llm/model-info?name=%20%20"]) {
        const { status, body } = await tap.get(query)
        expect(status).toBe(400)
        expect(body).toEqual({ error: expect.stringContaining("model name") })
      }
      expect(tap.huggingFace.requests).toEqual([])
    })

    test("a name that isn't owner/model is refused without asking Hugging Face", async () => {
      tap = await startTap()

      for (const name of ["just-a-name", "a/b/c", "../etc/passwd", "owner/..", "https://huggingface.co/Qwen/x"]) {
        const { status, body } = await tap.lookup(name)
        expect(status).toBe(400)
        expect(body).toEqual({ error: expect.stringContaining("owner/model") })
      }
      expect(tap.huggingFace.requests).toEqual([])
    })

    test("a model that doesn't exist", async () => {
      tap = await startTap()

      const { status, body } = await tap.lookup("nobody/no-such-model")

      expect(status).toBe(404)
      expect(body).toEqual({ error: "Couldn't find nobody/no-such-model on Hugging Face. Check the name and try again." })
    })

    test("a model with no GGUF files", async () => {
      tap = await startTap({
        models: { "Qwen/Qwen2.5-0.5B-Instruct": { files: [{ name: "model.safetensors", size: GB }] } },
      })

      const { status, body } = await tap.lookup("Qwen/Qwen2.5-0.5B-Instruct")

      expect(status).toBe(422)
      expect(body).toEqual({ error: expect.stringContaining("has no GGUF files") })
    })

    test("Hugging Face can't be reached", async () => {
      tap = await startTap({ models: { [REPO]: QWEN }, huggingFaceUrl: await unreachableUrl() })

      const { status, body } = await tap.lookup(REPO)

      expect(status).toBe(502)
      expect(body).toEqual({ error: "Couldn't reach Hugging Face. Check your internet connection and try again." })
    })

    test("Hugging Face answers with a server error", async () => {
      tap = await startTap({ models: { [REPO]: QWEN } })
      tap.huggingFace.failWith = 503

      const { status, body } = await tap.lookup(REPO)

      expect(status).toBe(502)
      expect(body).toEqual({ error: "Couldn't reach Hugging Face. Check your internet connection and try again." })
    })
  })
})
