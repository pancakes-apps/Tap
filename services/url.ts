import { lookup } from "node:dns/promises"
import { isIP } from "node:net"

/** A URL the scraper refuses to load. Its message is safe to show the user. */
export class UnsafeUrlError extends Error {}

/**
 * Parses `raw` and makes sure it points at the public internet over http(s).
 * Rejects other schemes (file:, chrome:, …) and hosts that resolve to
 * loopback, private, link-local or otherwise reserved addresses.
 */
export async function assertPublicHttpUrl(raw: string): Promise<URL> {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new UnsafeUrlError("That doesn't look like a valid URL.")
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError("Only http and https URLs can be scraped.")
  }

  await resolvePublicAddress(url.hostname)
  return url
}

/**
 * Looks `hostname` up once and returns an address to connect to, or throws if
 * any of its addresses is loopback, private or reserved. Connect to the returned
 * address itself: looking the name up again could give a different answer.
 */
export async function resolvePublicAddress(hostname: string): Promise<string> {
  const host = hostname.replace(/^\[|\]$/g, "")
  let addresses: string[]
  if (isIP(host)) {
    addresses = [host]
  } else {
    try {
      addresses = (await lookup(host, { all: true })).map((a) => a.address)
    } catch {
      throw new UnsafeUrlError(`Couldn't find a site at ${host}.`)
    }
  }

  if (addresses.length === 0 || addresses.some(isNonPublicAddress)) {
    throw new UnsafeUrlError("Local and private network addresses can't be scraped.")
  }

  return addresses[0]!
}

function isNonPublicAddress(address: string): boolean {
  const mappedV4 = ipv4FromMapped(address)
  if (mappedV4) return isNonPublicV4(mappedV4)
  return isIP(address) === 4 ? isNonPublicV4(address) : isNonPublicV6(address)
}

/** `::ffff:127.0.0.1` or its normalized hex form `::ffff:7f00:1` → `127.0.0.1`. */
function ipv4FromMapped(address: string): string | null {
  const dotted = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1]
  if (dotted) return dotted

  const hex = address.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i)
  if (!hex) return null
  const high = parseInt(hex[1]!, 16)
  const low = parseInt(hex[2]!, 16)
  return [high >> 8, high & 0xff, low >> 8, low & 0xff].join(".")
}

function isNonPublicV4(address: string): boolean {
  const [a = 0, b = 0] = address.split(".").map(Number)
  return (
    a === 0 || // "this" network
    a === 10 || // private
    a === 127 || // loopback
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local, cloud metadata
    (a === 172 && b >= 16 && b <= 31) || // private
    (a === 192 && b === 168) || // private
    a >= 224 // multicast and reserved
  )
}

function isNonPublicV6(address: string): boolean {
  const lower = address.toLowerCase()
  return (
    lower === "::" ||
    lower === "::1" ||
    /^f[cd]/.test(lower) || // unique local fc00::/7
    /^fe[89ab]/.test(lower) || // link-local fe80::/10
    lower.startsWith("ff") // multicast
  )
}
