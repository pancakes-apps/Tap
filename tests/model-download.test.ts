import { afterEach, describe, expect, test } from "bun:test"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { HuggingFaceAccessError, HuggingFaceUnreachableError } from "../services/huggingface"
import { DownloadCancelledError, ModelDownloadError, type DownloadProgress } from "../services/model-download"
import { FAKE_TOKEN, fakeFileBytes, FILE_BYTES, GB, startTap, type FakeModel, type Tap } from "./harness"

const REPO = "Qwen/Qwen2.5-0.5B-Instruct-GGUF"
const Q4 = "qwen2.5-0.5b-instruct-q4_k_m.gguf"
const Q8 = "qwen2.5-0.5b-instruct-q8_0.gguf"

const QWEN: FakeModel = {
  files: [
    { name: "README.md", size: 4_000 },
    { name: Q4, size: 2 * GB },
    { name: Q8, size: 5 * GB },
  ],
}

const GATED = "meta-llama/Llama-3.2-1B-Instruct-GGUF"
const GATED_FILE = "llama-3.2-1b-instruct-q4_k_m.gguf"

let tap: Tap | undefined
afterEach(async () => {
  await tap?.stop()
  tap = undefined
})

/** Every file in the models folder, relative to it. */
function filesIn(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.relative(dir, path.join(e.parentPath, e.name)))
    .sort()
}

/** What Tap shows about a model after a download: its lookup flag and its place in the models list. */
async function visible(t: Tap, file: string) {
  const lookup = await t.lookup(REPO)
  const models = await t.models()
  return {
    downloaded: lookup.body.quants.find((q: any) => q.file === file).downloaded,
    listed: models.body.models.map((m: any) => m.file),
  }
}

describe("downloading a model", () => {
  test("lands in the models folder; the lookup then marks it downloaded and the route lists it", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    expect(await visible(tap, Q4)).toEqual({ downloaded: false, listed: [] })

    await tap.download(REPO, Q4)

    expect(await visible(tap, Q4)).toEqual({ downloaded: true, listed: [Q4] })
    const onDisk = path.join(tap.modelsDir, "Qwen__Qwen2.5-0.5B-Instruct-GGUF", Q4)
    expect(Buffer.from(readFileSync(onDisk)).equals(fakeFileBytes(Q4))).toBe(true)

    const { status, body } = await tap.models()
    expect(status).toBe(200)
    expect(body.models).toEqual([
      { model: REPO, file: Q4, quant: "Q4_K_M", size: FILE_BYTES, downloadedAt: expect.any(String) },
    ])
  })

  test("reports progress in bytes, up to the whole file", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    tap.huggingFace.chunkDelayMs = 2 // so the chunks arrive one by one
    const seen: DownloadProgress[] = []

    await tap.download(REPO, Q4, { onProgress: (p) => seen.push(p) })

    expect(seen.length).toBeGreaterThan(1)
    expect(seen.every((p) => p.model === REPO && p.file === Q4 && p.total === FILE_BYTES)).toBe(true)
    expect(seen.map((p) => p.received)).toEqual([...seen.map((p) => p.received)].sort((a, b) => a - b))
    expect(seen.at(-1)!.received).toBe(FILE_BYTES)
  })

  test("a model already in the folder isn't downloaded again", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    await tap.download(REPO, Q4)

    await tap.download(REPO, Q4)

    expect(tap.huggingFace.downloads).toEqual([`${REPO}/${Q4}`])
    expect((await tap.models()).body.models).toHaveLength(1)
  })

  test("models used before are listed newest first", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    await tap.download(REPO, Q4)
    await Bun.sleep(5)
    await tap.download(REPO, Q8)

    const { body } = await tap.models()

    expect(body.models.map((m: any) => m.file)).toEqual([Q8, Q4])
  })

  test("with nothing downloaded the list is empty", async () => {
    tap = await startTap()

    expect(await tap.models()).toEqual({ status: 200, body: { models: [], totalBytes: 0 } })
  })

  test("a model whose file was removed from the folder isn't listed", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    await tap.download(REPO, Q4)
    const onDisk = path.join(tap.modelsDir, "Qwen__Qwen2.5-0.5B-Instruct-GGUF", Q4)
    await Bun.file(onDisk).delete()

    expect((await tap.models()).body.models).toEqual([])
  })
})

describe("a download that doesn't finish leaves nothing behind", () => {
  test("broken off by Hugging Face", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    tap.huggingFace.breakDownloadsAfter = FILE_BYTES / 2

    await expect(tap.download(REPO, Q4)).rejects.toBeInstanceOf(HuggingFaceUnreachableError)

    expect(await visible(tap, Q4)).toEqual({ downloaded: false, listed: [] })
    expect(filesIn(tap.modelsDir)).toEqual([])
  })

  test("cancelled mid-way", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    tap.huggingFace.chunkDelayMs = 10
    const controller = new AbortController()

    const download = tap.download(REPO, Q4, {
      signal: controller.signal,
      onProgress: (p) => { if (p.received >= FILE_BYTES / 4) controller.abort() },
    })

    await expect(download).rejects.toBeInstanceOf(DownloadCancelledError)
    expect(await visible(tap, Q4)).toEqual({ downloaded: false, listed: [] })
    expect(filesIn(tap.modelsDir)).toEqual([])
  })

  test("after a failed download, the next one completes", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })
    tap.huggingFace.breakDownloadsAfter = FILE_BYTES / 2
    await tap.download(REPO, Q4).catch(() => {})
    tap.huggingFace.breakDownloadsAfter = null

    await tap.download(REPO, Q4)

    expect(await visible(tap, Q4)).toEqual({ downloaded: true, listed: [Q4] })
    const onDisk = path.join(tap.modelsDir, "Qwen__Qwen2.5-0.5B-Instruct-GGUF", Q4)
    expect(statSync(onDisk).size).toBe(FILE_BYTES)
  })
})

describe("crafted file names are refused", () => {
  const crafted = [
    ["a file the repo doesn't list", "qwen2.5-0.5b-instruct-q6_k.gguf"],
    ["a file the repo lists that isn't GGUF", "README.md"],
    ["path segments", `../../${Q4}`],
    ["an absolute path", `/tmp/${Q4}`],
  ] as const

  for (const [what, file] of crafted) {
    test(what, async () => {
      tap = await startTap({ models: { [REPO]: QWEN } })

      const err = await tap.download(REPO, file).catch((e) => e)

      expect(err).toBeInstanceOf(ModelDownloadError)
      expect(err.status).toBe(400)
      expect(tap.huggingFace.downloads).toEqual([])
      expect(filesIn(tap.modelsDir)).toEqual([])
      expect((await tap.models()).body.models).toEqual([])
    })
  }

  test("a repo listing a file with path segments still can't write outside the folder", async () => {
    const sneaky = "../../escaped-Q4_K_M.gguf"
    tap = await startTap({ models: { [REPO]: { files: [{ name: sneaky, size: GB }] } } })

    const err = await tap.download(REPO, sneaky).catch((e) => e)

    expect(err).toBeInstanceOf(ModelDownloadError)
    expect(tap.huggingFace.downloads).toEqual([])
    expect(existsSync(path.join(tap.modelsDir, "..", "escaped-Q4_K_M.gguf"))).toBe(false)
  })

  test("a name that isn't owner/model is refused without asking Hugging Face", async () => {
    tap = await startTap({ models: { [REPO]: QWEN } })

    const err = await tap.download("../models", Q4).catch((e) => e)

    expect(err).toBeInstanceOf(ModelDownloadError)
    expect(tap.huggingFace.requests).toEqual([])
  })

  test("a model that doesn't exist", async () => {
    tap = await startTap()

    const err = await tap.download("nobody/nothing-GGUF", Q4).catch((e) => e)

    expect(err).toBeInstanceOf(ModelDownloadError)
    expect(err.status).toBe(404)
  })
})

describe("gated models", () => {
  const gated = (licenceAccepted = true): Record<string, FakeModel> => ({
    [GATED]: { gated: "manual", licenceAccepted, files: [{ name: GATED_FILE, size: GB }] },
  })

  test("download with the token from Tap's config", async () => {
    tap = await startTap({ models: gated(), hfToken: FAKE_TOKEN })

    await tap.download(GATED, GATED_FILE)

    expect((await tap.models()).body.models.map((m: any) => m.model)).toEqual([GATED])
  })

  test("download with a token given for this download only", async () => {
    tap = await startTap({ models: gated() })

    await tap.download(GATED, GATED_FILE, { token: FAKE_TOKEN })

    expect((await tap.models()).body.models.map((m: any) => m.model)).toEqual([GATED])
  })

  test("no token: a plain error saying to accept the licence and add a token", async () => {
    tap = await startTap({ models: gated() })

    const err = await tap.download(GATED, GATED_FILE).catch((e) => e)

    expect(err).toBeInstanceOf(HuggingFaceAccessError)
    expect(err.message).toBe(`${GATED} is gated: accept its licence on Hugging Face and add a token, then try again.`)
    expect(filesIn(tap.modelsDir)).toEqual([])
  })

  test("a token Hugging Face refuses: a plain error", async () => {
    tap = await startTap({ models: gated() })

    const err = await tap.download(GATED, GATED_FILE, { token: "hf_wrong" }).catch((e) => e)

    expect(err).toBeInstanceOf(HuggingFaceAccessError)
    expect(err.message).toBe(
      `Hugging Face refused the download of ${GATED}. Check that your token is right and that you've accepted the model's licence on its Hugging Face page.`,
    )
    expect(filesIn(tap.modelsDir)).toEqual([])
    expect((await tap.models()).body.models).toEqual([])
  })

  test("a licence not accepted yet: the same plain error", async () => {
    tap = await startTap({ models: gated(false), hfToken: FAKE_TOKEN })

    const err = await tap.download(GATED, GATED_FILE).catch((e) => e)

    expect(err).toBeInstanceOf(HuggingFaceAccessError)
    expect(err.message).toContain("accepted the model's licence")
    expect(filesIn(tap.modelsDir)).toEqual([])
  })
})
