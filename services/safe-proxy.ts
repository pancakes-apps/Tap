import net from "node:net"
import { resolvePublicAddress, UnsafeUrlError } from "./url"

const MAX_HEAD_BYTES = 64 * 1024
const HEAD_END = "\r\n\r\n"

export interface SafeProxy {
  /** Pass to Chrome as `--proxy-server`. */
  url: string
  /** Why the most recent connection was refused, if any was. */
  blockedReason: string | null
  close: () => Promise<void>
}

/**
 * A local HTTP proxy for the scraper's Chrome. Chrome sends it hostnames rather
 * than looking them up itself, so this is the only place a name is resolved: it
 * checks the address and connects to that exact address. That closes the gap
 * where a name passes the check and then resolves to a private address
 * (DNS rebinding).
 */
export async function startSafeProxy(): Promise<SafeProxy> {
  const sockets = new Set<net.Socket>()
  const track = (socket: net.Socket) => {
    sockets.add(socket)
    socket.on("close", () => sockets.delete(socket))
    socket.on("error", () => socket.destroy())
  }

  const proxy: SafeProxy = {
    url: "",
    blockedReason: null,
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy()
        server.close(() => resolve())
      }),
  }

  const server = net.createServer((client) => {
    track(client)
    let head = Buffer.alloc(0)

    const onData = (chunk: Buffer) => {
      head = Buffer.concat([head, chunk])
      const end = head.indexOf(HEAD_END)
      if (end === -1) {
        if (head.length > MAX_HEAD_BYTES) client.destroy()
        return
      }
      client.off("data", onData)
      client.pause()
      const rest = head.subarray(end + HEAD_END.length)
      forward(client, head.subarray(0, end).toString("latin1"), rest).catch((err) => {
        if (err instanceof UnsafeUrlError) proxy.blockedReason = err.message
        // Dropping the connection makes Chrome fail the request outright, rather
        // than render an error page that would be scraped as if it were content.
        client.destroy()
      })
    }

    client.on("data", onData)
  })

  async function forward(client: net.Socket, head: string, rest: Buffer) {
    const [requestLine = "", ...headerLines] = head.split("\r\n")
    const [method = "", target = "", version = "HTTP/1.1"] = requestLine.split(" ")

    // HTTPS (and WebSockets): "CONNECT host:port", then raw bytes both ways.
    if (method === "CONNECT") {
      const { hostname, port } = new URL(`http://${target}`)
      const upstream = await connectChecked(hostname, Number(port) || 443)
      client.write(`${version} 200 Connection Established${HEAD_END}`)
      return pipe(client, upstream, rest)
    }

    // Plain HTTP: "GET http://host/path". Send it on in origin form, one request
    // per connection, so a reused connection can't reach a different host.
    const url = new URL(target)
    if (url.protocol !== "http:") throw new Error(`Unsupported proxy target ${target}`)
    const upstream = await connectChecked(url.hostname, Number(url.port) || 80)
    const headers = headerLines.filter((line) => !/^(proxy-connection|connection|keep-alive):/i.test(line))
    const outgoingHead = [`${method} ${url.pathname}${url.search} ${version}`, ...headers, "Connection: close"].join("\r\n")
    upstream.write(outgoingHead + HEAD_END)
    pipe(client, upstream, rest)
  }

  async function connectChecked(hostname: string, port: number): Promise<net.Socket> {
    const address = await resolvePublicAddress(hostname)
    return new Promise((resolve, reject) => {
      const upstream = net.connect({ host: address, port })
      track(upstream)
      upstream.once("connect", () => resolve(upstream))
      upstream.once("error", reject)
    })
  }

  function pipe(client: net.Socket, upstream: net.Socket, rest: Buffer) {
    if (rest.length) upstream.write(rest)
    client.pipe(upstream)
    upstream.pipe(client)
    client.resume()
  }

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address() as net.AddressInfo
  proxy.url = `http://127.0.0.1:${port}`
  return proxy
}
