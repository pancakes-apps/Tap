import puppeteer from "puppeteer"

/**
 * Chrome's sandbox keeps each page in a locked box, so a page that breaks Chrome
 * still can't reach your files. It stays on unless TAP_NO_SANDBOX is set, for the
 * few setups where it can't start (running as root, Docker, some Linux distros).
 */
export const sandboxDisabled = ["1", "true", "yes"].includes((Bun.env.TAP_NO_SANDBOX ?? "").trim().toLowerCase())

/** Chrome wouldn't start because its sandbox isn't available on this machine. */
export class SandboxUnavailableError extends Error {}

/** Chrome wouldn't start for any other reason, such as a missing or half-unpacked install. */
export class ChromeLaunchError extends Error {}

export const SANDBOX_HELP = [
    "Chrome couldn't start its sandbox on this machine.",
    "This happens when Tap runs as root, inside Docker, or on Linux distros that restrict it (like Ubuntu 23.10+).",
    "See \"Running on Linux and Docker\" in the README to fix it, or start Tap with TAP_NO_SANDBOX=1 to run Chrome without the sandbox.",
].join(" ")

// Chrome's own messages when the sandbox can't start.
const SANDBOX_FAILURE = /no usable sandbox|without --no-sandbox|sandbox helper|setuid sandbox|move to new namespace/i

/** Launches headless Chrome with all of its traffic sent through `proxyUrl`. */
export async function launchChrome(proxyUrl: string) {
    const args = [
        // Docker gives /dev/shm only 64 MB, which makes Chrome crash on big pages; harmless elsewhere.
        "--disable-dev-shm-usage",
        "--disable-gpu",
        `--proxy-server=${proxyUrl}`,
        // Chrome skips the proxy for localhost by default; "<-loopback>" turns that off.
        "--proxy-bypass-list=<-loopback>",
    ]
    if (sandboxDisabled) args.push("--no-sandbox")

    try {
        return await puppeteer.launch({ headless: true, executablePath: await puppeteer.executablePath(), args })
    } catch (err) {
        if (!sandboxDisabled && err instanceof Error && SANDBOX_FAILURE.test(err.message)) {
            throw new SandboxUnavailableError(SANDBOX_HELP, { cause: err })
        }
        throw new ChromeLaunchError("Chrome couldn't start. See \"If Chrome won't start\" in the README.", { cause: err })
    }
}
