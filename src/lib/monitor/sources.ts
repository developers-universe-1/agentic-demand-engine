import { z } from 'zod'
import { readFile, stat } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { readPublicText } from '../providers/public-http'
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
export { publicIpv4 } from '../providers/public-http'
export const readPublicFeed = readPublicText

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
