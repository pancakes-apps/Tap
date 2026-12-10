import puppeteer from "puppeteer"
import TurndownService from "turndown"
import { startSafeProxy } from "./safe-proxy"
import { assertPublicHttpUrl, UnsafeUrlError } from "./url"
import { defaultSettings, type ScrapeSettings } from "../shared/scrape-settings"

/** The page didn't finish loading within the timeout setting. */
export class PageTimeoutError extends Error {}

const INLINE_SCHEMES = ['data:', 'blob:']

// `settings` must already be checked with parseSettings (shared/scrape-settings.ts).
const scrapeModule = async ( url: string, settings: ScrapeSettings = defaultSettings() ) => {
    const target = await assertPublicHttpUrl(url)

    // All of Chrome's traffic goes through this proxy, which checks every address it connects to.
    const proxy = await startSafeProxy()
    try {
        const browser = await puppeteer.launch({
            headless: true,
            executablePath: await puppeteer.executablePath(),
            args: [
                `--no-sandbox`, `--headless`, `--disable-gpu`, `--disable-dev-shm-usage`, '--single-process',
                `--proxy-server=${proxy.url}`,
                // Chrome skips the proxy for localhost by default; "<-loopback>" turns that off.
                '--proxy-bypass-list=<-loopback>',
            ],
        })

        try {
            return await scrapeWith(browser, target, proxy, settings)
        } finally {
            await browser.close()
        }
    } finally {
        await proxy.close()
    }
}

async function scrapeWith(
    browser: Awaited<ReturnType<typeof puppeteer.launch>>,
    target: URL,
    proxy: { blockedReason: string | null },
    settings: ScrapeSettings,
) {
    const page = await browser.newPage()
    let blockedNavigation: string | null = null

    await page.setJavaScriptEnabled(settings.javaScript)
    if (settings.userAgent) await page.setUserAgent(settings.userAgent)
    const skipResources: string[] = settings.skipResources

    // Enable request interception FIRST
    await page.setRequestInterception(true)

    // Every request the page makes (redirects, scripts, XHR) must also go to the public internet.
    page.on('request', async (req) => {
        try {
            const requestUrl = req.url()
            if (skipResources.includes(req.resourceType())) return await req.abort()
            if (!INLINE_SCHEMES.some((scheme) => requestUrl.startsWith(scheme))) {
                await assertPublicHttpUrl(requestUrl)
            }
            await req.continue()
        } catch (err) {
            // Remember why the page itself was blocked (e.g. it redirected to a private address).
            if (err instanceof UnsafeUrlError && req.isNavigationRequest() && req.frame() === page.mainFrame()) {
                blockedNavigation = err.message
            }
            await req.abort().catch(() => {})
        }
    });

    try {
        await page.goto(target.href, { waitUntil: settings.waitUntil, timeout: settings.timeoutSeconds * 1000 });
    } catch (err) {
        const reason = blockedNavigation ?? proxy.blockedReason
        if (reason) throw new UnsafeUrlError(`That page redirects somewhere that can't be scraped. ${reason}`)
        if (err instanceof Error && err.name === 'TimeoutError') {
            throw new PageTimeoutError(`That page took longer than ${settings.timeoutSeconds} seconds to load. Try again, or give it more time in Settings.`)
        }
        throw err
    }

    console.log('Execute custom JavaScript on the page to manipulate DOM')
    // tag names are checked against TAG_PATTERN, so they are safe as selectors
    await page.evaluate((tagsToRemove: string[]) => {
        tagsToRemove.forEach(tag => {
            document.querySelectorAll(tag).forEach(el => el.remove())
        })
    }, settings.removeTags)

    const modifiedHTML = await page.content()

    console.log('Converting modified html to markdown')
    const turndownService = new TurndownService(settings.markdown)
    const modifiedHTMLAsMarkdown = turndownService.turndown(modifiedHTML)

    return {
        site_data_as_html: modifiedHTML,
        site_data_as_markdown: modifiedHTMLAsMarkdown,
    }
}

export default scrapeModule
