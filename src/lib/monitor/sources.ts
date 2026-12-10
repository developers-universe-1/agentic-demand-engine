import { z } from 'zod'
import { readFile, stat } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { get } from 'node:https'
import { lookup } from 'node:dns/promises'
import { BlockList } from 'node:net'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { identifier } from '../intent/schemas'
import { monitorRecord, type MonitorRecord } from './schemas'
const MAX_BYTES = 2_000_000
const base = z.object({ id: identifier, label: z.string().min(1).max(200), category: z.enum(['posts', 'jobs', 'news', 'events', 'launches', 'general']).default('general') })
const sourceSchema = z.discriminatedUnion('type', [
  base.extend({ type: z.literal('file'), path: z.string().min(1).max(2000) }).strict(),
  base.extend({ type: z.literal('rss'), url: z.url(), subject: monitorRecord.omit({ signals: true }).optional(), context: z.enum(['first_party', 'company_event', 'unknown']).default('unknown') }).strict(),
])
export type MonitorSource = z.infer<typeof sourceSchema>
export async function readBoundedFile(path: string) {
  if ((await stat(path)).size > MAX_BYTES) throw new Error('Source exceeds 2 MB')
  const data = await readFile(path)
  if (data.byteLength > MAX_BYTES) throw new Error('Source exceeds 2 MB')
  return data.toString('utf8')
}
export async function sourceRegistry(): Promise<MonitorSource[]> {
  const file = process.env.DEMAND_MONITOR_SOURCES
  if (!file) return []
  const sources = z.array(sourceSchema).max(50).parse(JSON.parse(await readBoundedFile(file)))
  if (new Set(sources.map(source => source.id)).size !== sources.length) throw new Error('Source IDs must be unique')
  return sources.map(source => source.type === 'file' ? { ...source, path: resolve(dirname(resolve(file)), source.path) } : source)
}
const privateNetworks = new BlockList()
for (const [network, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['192.0.0.0', 24], ['192.0.2.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as const) privateNetworks.addSubnet(network, prefix, 'ipv4')
export function publicIpv4(address: string) { return !privateNetworks.check(address, 'ipv4') }
export async function readPublicFeed(input: string): Promise<string> {
  const url = new URL(input)
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) throw new Error('RSS source must use public HTTPS without credentials or custom ports')
  let dnsTimer: ReturnType<typeof setTimeout> | undefined
  const address = await Promise.race([
    lookup(url.hostname, { family: 4 }),
    new Promise<never>((_, reject) => { dnsTimer = setTimeout(() => reject(new Error('Source DNS timed out')), 5000) }),
  ]).finally(() => clearTimeout(dnsTimer))
  if (!publicIpv4(address.address)) throw new Error('Private or reserved feed addresses are not allowed')
  return new Promise((resolve, reject) => {
    const req = get(url, { family: 4, agent: false, lookup: (_host, _options, callback) => callback(null, address.address, 4), headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml', 'User-Agent': 'Community-Demand-Engine/1.0' } }, response => {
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
function text(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (value && typeof value === 'object' && '#text' in value) return text((value as Record<string, unknown>)['#text'])
  return ''
}
function plain(value: unknown) { return text(value).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() }
export function parseFeed(xml: string, source: Extract<MonitorSource, { type: 'rss' }>): { records: MonitorRecord[]; skipped: number } {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) throw new Error('Feed must be valid RSS/Atom without DTD or entity declarations')
  const parsed = new XMLParser({ ignoreAttributes: false, processEntities: false, parseTagValue: false }).parse(xml)
  if (!parsed.rss?.channel && !parsed.feed) throw new Error('Expected RSS or Atom feed')
  const entries = parsed.rss?.channel?.item ?? parsed.feed?.entry ?? []
  const items = Array.isArray(entries) ? entries : [entries]
  if (items.length > 500) throw new Error('Feed exceeds 500 entries; configure a smaller feed')
  const records: MonitorRecord[] = []
  let skipped = 0
  for (const item of items) {
    const links = Array.isArray(item.link) ? item.link : [item.link]
    const link = links.find((candidate: unknown) => candidate && typeof candidate === 'object' && (!('@_rel' in candidate) || (candidate as Record<string, unknown>)['@_rel'] === 'alternate'))
    const url = typeof link === 'object' && link ? link['@_href'] : text(item.link)
    const date = text(item.pubDate ?? item.published ?? item.updated)
    const timestamp = Date.parse(date)
    const body = plain(item.description ?? item.summary ?? item.content)
    const content = [plain(item.title), body].filter(Boolean).join('. ').slice(0, 4000)
    if (!url || !Number.isFinite(timestamp) || !content) { skipped++; continue }
    const hash = createHash('sha256').update(String(url)).digest('hex')
    const candidate = monitorRecord.safeParse({ ...(source.subject ?? { person_id: `entry-${hash.slice(0, 32)}`, name: 'Unattributed feed entry' }), signals: [{ id: hash, text: content, source_url: url, published_at: new Date(timestamp).toISOString(), source: 'web', context: source.subject ? source.context : 'unknown' }] })
    if (candidate.success) records.push(candidate.data); else skipped++
  }
  return { records, skipped }
}
export async function collectSource(source: MonitorSource): Promise<{ records: MonitorRecord[]; skipped: number }> {
  if (source.type === 'file') return { records: z.array(monitorRecord).max(500).parse(JSON.parse(await readBoundedFile(source.path))), skipped: 0 }
  return parseFeed(await readPublicFeed(source.url), source)
}
