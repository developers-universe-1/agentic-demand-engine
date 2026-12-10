import { get } from 'node:https'
import { lookup } from 'node:dns/promises'
import { BlockList } from 'node:net'
const MAX_BYTES = 2_000_000
const privateNetworks = new BlockList()
for (const [network, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['192.0.0.0', 24], ['192.0.2.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as const) privateNetworks.addSubnet(network, prefix, 'ipv4')
export function publicIpv4(address: string) { return !privateNetworks.check(address, 'ipv4') }
export async function readPublicText(input: string, accept = 'application/rss+xml, application/atom+xml, application/xml, text/xml'): Promise<string> {
  const url = new URL(input)
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) throw new Error('Source must use public HTTPS without credentials or custom ports')
  let dnsTimer: ReturnType<typeof setTimeout> | undefined
  const address = await Promise.race([
    lookup(url.hostname, { family: 4 }),
    new Promise<never>((_, reject) => { dnsTimer = setTimeout(() => reject(new Error('Source DNS timed out')), 5000) }),
  ]).finally(() => clearTimeout(dnsTimer))
  if (!publicIpv4(address.address)) throw new Error('Private or reserved feed addresses are not allowed')
  return new Promise((resolve, reject) => {
    const req = get(url, { family: 4, agent: false, lookup: (_host, _options, callback) => callback(null, address.address, 4), headers: { Accept: accept, 'User-Agent': 'Community-Demand-Engine/1.0' } }, response => {
      if (!response.statusCode || response.statusCode < 200 || response.statusCode >= 300) { response.resume(); reject(new Error(`Feed returned HTTP ${response.statusCode}; redirects are not followed`)); return }
      let size = 0
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => { size += chunk.byteLength; if (size > MAX_BYTES) req.destroy(new Error('Feed exceeds 2 MB')); else chunks.push(chunk) })
      response.on('error', reject)
      response.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    })
    const timeout = setTimeout(() => req.destroy(new Error('Feed request timed out')), 15000)
    req.on('error', reject)
    req.on('close', () => clearTimeout(timeout))
  })
}
