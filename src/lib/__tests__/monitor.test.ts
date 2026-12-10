import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { executeMonitor, runMonitor, tickMonitors, acquireMonitorLease } from '../monitor/engine'
import { monitorDb, requireMonitor } from '../monitor/storage'
import { drainMonitorDeliveries } from '../monitor/delivery'
import * as sources from '../monitor/sources'
import { monitorRecord, type MonitorRecord } from '../monitor/schemas'
import { closeStore, getDocument, putDocument } from '../intent/store'
import { executeIntent } from '../intent/engine'
import { toolDefinitions } from '../tools'
let directory: string
const previousData = process.env.DEMAND_DATA_DIR, previousSources = process.env.DEMAND_MONITOR_SOURCES
const baseConfig = { name: 'Buyer monitor', request: 'Find founders who want help replacing outbound tools', criteria: { titles: ['Founder'] }, keywords: ['outbound'], audience_id: 'audience', min_fit_score: 100 }
const candidate = (id = 'person-1', wording = 'We are looking for outbound help', ageHours = 1): MonitorRecord => monitorRecord.parse({ person_id: id, name: `Example ${id}`, title: 'Founder', company: 'Example Corp', company_domain: 'example.org', profile_url: `https://example.org/people/${id}`, signals: [{ id: `post-${id}`, text: wording, source_url: `https://example.org/posts/${id}`, published_at: new Date(Date.now() - ageHours * 3600000).toISOString(), context: 'first_party' }] })
async function create(extra: object = {}) {
  const result = await executeMonitor('create_intent_monitor', { config: { ...baseConfig, ...extra } }) as { monitor_id: string }
  return result.monitor_id
}
async function active(extra: object = {}) { const id = await create(extra); await executeMonitor('resume_intent_monitor', { monitor_id: id }); return id }
beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'monitor-unit-')); process.env.DEMAND_DATA_DIR = directory; delete process.env.DEMAND_MONITOR_SOURCES })
afterEach(() => { jest.restoreAllMocks(); closeStore(); rmSync(directory, { recursive: true, force: true }); if (previousData === undefined) delete process.env.DEMAND_DATA_DIR; else process.env.DEMAND_DATA_DIR = previousData; if (previousSources === undefined) delete process.env.DEMAND_MONITOR_SOURCES; else process.env.DEMAND_MONITOR_SOURCES = previousSources })
function configureFile(records: MonitorRecord[]) {
  const file = join(directory, 'feed.json'), registry = join(directory, 'sources.json')
  writeFileSync(file, JSON.stringify(records)); writeFileSync(registry, JSON.stringify([{ id: 'feed', type: 'file', label: 'Test feed', path: file }]))
  process.env.DEMAND_MONITOR_SOURCES = registry
  return file
}
describe('persistent monitor lifecycle and delivery', () => {
  it('creates paused, validates source availability, and requires active state', async () => {
    const id = await create()
    expect(requireMonitor(id).status).toBe('paused')
    await expect(runMonitor(id, [candidate()])).rejects.toThrow('paused')
    const unavailable = await create({ source_ids: ['not-registered'] })
    await expect(executeMonitor('resume_intent_monitor', { monitor_id: unavailable })).rejects.toThrow('Register')
    expect(await executeMonitor('preview_intent_monitor', { config: baseConfig })).toMatchObject({ software_fee: 0, paid_requests: false, suggestions: expect.any(Array) })
  })
  it('delivers matching evidence once across retries and reconnects without overwriting existing intent data', async () => {
    putDocument('targeting', 'existing', { name: 'Keep me' })
    const id = await active()
    const records = [candidate(), candidate('negative', 'We are not looking for outbound help'), candidate('old', 'We are looking for outbound help', 1000)]
    expect(await runMonitor(id, records)).toMatchObject({ matched: 1, delivered: 1 })
    closeStore()
    expect(await runMonitor(id, records)).toMatchObject({ new_events: 0, delivered: 0 })
    expect(executeIntent('get_intent_list', { list_id: 'audience' })).toMatchObject({ total: 1, results: [{ evidence: [{ source_url: 'https://example.org/posts/person-1' }] }] })
    expect(getDocument('targeting', 'existing')).toEqual({ name: 'Keep me' })
  })
  it('uses rules plus a review queue, rejects adverts and permits authorized context review', async () => {
    const id = await active()
    const ambiguous = candidate('ambiguous'); ambiguous.signals[0].context = 'unknown'
    expect(await runMonitor(id, [ambiguous, candidate('advert', 'We offer outbound services, buy now')])).toMatchObject({ review: 1, matched: 0, delivered: 0 })
    const events = await executeMonitor('list_intent_monitor_events', { monitor_id: id, decision: 'review' }) as { events: { id: string }[] }
    expect(await executeMonitor('review_intent_monitor_event', { monitor_id: id, event_id: events.events[0].id, verdict: 'approve', reason: 'I verified that this is the original author asking for help.' })).toMatchObject({ delivered: 1, outreach_sent: false })
    expect(await executeMonitor('review_intent_monitor_event', { monitor_id: id, event_id: events.events[0].id, verdict: 'approve', reason: 'Same verified author.' })).toMatchObject({ delivered: 0 })
  })
  it('handles company events according to monitor mode instead of treating them as buyer requests', async () => {
    const person = candidate('hiring', 'We are hiring our first outbound sales leader. Apply now'); person.signals[0].context = 'company_event'
    const buyerId = await active()
    expect(await runMonitor(buyerId, [person])).toMatchObject({ matched: 0 })
    const companyId = await active({ intent_mode: 'company_event', audience_id: 'company-audience' })
    expect(await runMonitor(companyId, [person])).toMatchObject({ matched: 1, delivered: 1 })
  })
  it('respects exclusions across sources and removes only monitor-owned audience rows on rule changes', async () => {
    const id = await active()
    await runMonitor(id, [candidate()])
    const audience = getDocument<any>('list', 'audience')
    audience.results.push({ person_id: 'manual', name: 'Manually saved', evidence: [], company: 'Example Corp' }); putDocument('list', 'audience', audience)
    const updated = await executeMonitor('update_intent_monitor', { monitor_id: id, expected_revision: 1, config: { ...baseConfig, exclude_company_domains: ['example.org'] } })
    expect(updated).toMatchObject({ revision: 2, status: 'paused' })
    expect(executeIntent('get_intent_list', { list_id: 'audience' })).toMatchObject({ total: 1, results: [{ person_id: 'manual' }] })
    await executeMonitor('resume_intent_monitor', { monitor_id: id })
    expect(await runMonitor(id, [candidate()])).toMatchObject({ matched: 0, delivered: 0 })
    const events = await executeMonitor('list_intent_monitor_events', { monitor_id: id, decision: 'blocked' }) as { events: { id: string }[] }
    await expect(executeMonitor('review_intent_monitor_event', { monitor_id: id, event_id: events.events[0].id, verdict: 'approve', reason: 'Try override' })).rejects.toThrow()
  })
  it('checks optimistic revisions and invalidates work paused during collection', async () => {
    configureFile([candidate()])
    const id = await active({ source_ids: ['feed'] })
    let release!: (value: { records: MonitorRecord[]; skipped: number }) => void
    const collect = jest.spyOn(sources, 'collectSource').mockImplementation(() => new Promise(resolve => { release = resolve }))
    const running = runMonitor(id)
    while (!collect.mock.calls.length) await new Promise(resolve => setTimeout(resolve, 1))
    await executeMonitor('pause_intent_monitor', { monitor_id: id })
    release({ records: [candidate()], skipped: 0 })
    expect(await running).toMatchObject({ status: 'superseded', new_events: 0 })
    expect((await executeMonitor('list_intent_monitor_events', { monitor_id: id }) as { total: number }).total).toBe(0)
    await expect(executeMonitor('update_intent_monitor', { monitor_id: id, expected_revision: 2, config: baseConfig })).rejects.toThrow('revision')
  })
  it('prevents competing leases and recovers an expired lease', async () => {
    const id = await active()
    expect(acquireMonitorLease(id)).toBeDefined()
    expect(await runMonitor(id, [candidate()])).toMatchObject({ status: 'busy_or_not_due' })
    monitorDb().prepare('UPDATE monitors SET lease_until=? WHERE id=?').run(Date.now() - 1, id)
    expect(await runMonitor(id, [candidate()])).toMatchObject({ matched: 1, delivered: 1 })
  })
  it('recovers queued delivery after a simulated crash and preserves at-most-once audience insertion', async () => {
    const id = await active()
    await runMonitor(id, [candidate()])
    const audience = getDocument<any>('list', 'audience'); audience.results = []; putDocument('list', 'audience', audience)
    monitorDb().prepare("UPDATE monitor_outbox SET state='pending' WHERE monitor_id=?").run(id)
    monitorDb().prepare("UPDATE monitor_events SET delivery='pending' WHERE monitor_id=?").run(id)
    closeStore()
    expect(drainMonitorDeliveries(id).delivered).toBe(1)
    expect(drainMonitorDeliveries(id).delivered).toBe(0)
    expect(executeIntent('get_intent_list', { list_id: 'audience' })).toMatchObject({ total: 1 })
  })
  it('polls registered files, catches late evidence in overlap, and persists retry/source health', async () => {
    const file = configureFile([candidate()])
    const id = await active({ source_ids: ['feed'] })
    await tickMonitors()
    const records = JSON.parse(readFileSync(file, 'utf8')); records.push(candidate('late', 'We are looking for outbound help', 2))
    writeFileSync(file, JSON.stringify(records))
    expect(await runMonitor(id)).toMatchObject({ new_events: 1, matched: 1 })
    writeFileSync(file, '{bad json')
    expect(await runMonitor(id)).toMatchObject({ status: 'partial' })
    const health = await executeMonitor('get_intent_monitor', { monitor_id: id }) as any
    expect(health.source_health[0].failures).toBe(1)
    expect(health.source_health[0].last_error).toBeTruthy()
    expect(await runMonitor(id)).toMatchObject({ status: 'partial', deferred_sources: ['feed'] })
    expect((await executeMonitor('list_intent_monitors', {}) as { total: number }).total).toBe(1)
  })
  it('keeps a full audience delivery pending instead of dropping the signal', async () => {
    const id = await active()
    putDocument('list', 'audience', { list_id: 'audience', name: 'Full', results: Array.from({ length: 500 }, (_, n) => ({ person_id: `manual-${n}`, name: 'Manual', evidence: [] })) })
    expect(await runMonitor(id, [candidate()])).toMatchObject({ matched: 1, delivered: 0 })
    expect(await executeMonitor('get_intent_monitor', { monitor_id: id })).toMatchObject({ pending_deliveries: 1 })
  })
  it('runs a deeper due check independently of a slower normal interval and revisits older evidence', async () => {
    const file = configureFile([candidate()])
    const id = await active({ source_ids: ['feed'], interval_minutes: 1440, deep_interval_hours: 6 })
    await runMonitor(id)
    const records = JSON.parse(readFileSync(file, 'utf8')); records.push(candidate('deep-history', 'We are looking for outbound help', 400))
    writeFileSync(file, JSON.stringify(records))
    expect(await runMonitor(id)).toMatchObject({ deep: false, new_events: 0 })
    monitorDb().prepare('UPDATE monitors SET next_due=?,next_deep_due=? WHERE id=?').run(Date.now() + 86400000, Date.now() - 1, id)
    const tick = await tickMonitors()
    expect(tick).toEqual(expect.arrayContaining([expect.objectContaining({ deep: true, new_events: 1, delivered: 1 })]))
  })
  it('deduplicates equivalent evidence URLs across sources without merging by name', async () => {
    const first = candidate('alias-one'), second = candidate('alias-two')
    second.profile_url = first.profile_url
    second.signals[0].source_url = first.signals[0].source_url + '?utm_source=copy'
    const file = configureFile([first])
    const secondFile = join(directory, 'other.json'); writeFileSync(secondFile, JSON.stringify([second]))
    writeFileSync(process.env.DEMAND_MONITOR_SOURCES!, JSON.stringify([{ id: 'feed', type: 'file', label: 'First', path: file }, { id: 'other', type: 'file', label: 'Other', path: secondFile }]))
    const id = await active({ source_ids: ['feed', 'other'] })
    expect(await runMonitor(id)).toMatchObject({ new_events: 1, delivered: 1 })
    expect(executeIntent('get_intent_list', { list_id: 'audience' })).toMatchObject({ total: 1 })
  })
  it('marks side effects accurately for agent hosts', () => {
    expect(toolDefinitions.find(tool => tool.name === 'create_intent_monitor')?.annotations).toMatchObject({ readOnlyHint: false, idempotentHint: false })
    expect(toolDefinitions.find(tool => tool.name === 'run_intent_monitor_once')?.annotations).toMatchObject({ readOnlyHint: false, openWorldHint: true })
    expect(toolDefinitions.find(tool => tool.name === 'get_intent_monitor')?.annotations).toMatchObject({ readOnlyHint: true })
  })
})
describe('bounded source adapters', () => {
  it('parses RSS and Atom without inventing an author or timestamp', () => {
    const feed = { id: 'news', label: 'News', type: 'rss' as const, category: 'news' as const, url: 'https://example.org/rss', context: 'unknown' as const }
    const rss = '<rss version="2.0"><channel><item><title>Looking for outbound help</title><link>https://example.org/a</link><pubDate>Wed, 09 Dec 2026 12:00:00 GMT</pubDate></item><item><title>No timestamp</title><link>https://example.org/b</link></item></channel></rss>'
    const result = sources.parseFeed(rss, feed)
    expect(result).toMatchObject({ skipped: 1, records: [{ name: 'Unattributed feed entry', signals: [{ context: 'unknown', source_url: 'https://example.org/a' }] }] })
    const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>We are looking for outbound help</title><link rel="alternate" href="https://example.org/a"/><updated>2026-12-09T12:00:00Z</updated></entry></feed>'
    expect(sources.parseFeed(atom, feed).records).toHaveLength(1)
    expect(() => sources.parseFeed('<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///private">]><rss/>', feed)).toThrow('DTD')
  })
  it('rejects private addresses and non-HTTPS sources before collection', async () => {
    expect(sources.publicIpv4('127.0.0.1')).toBe(false)
    expect(sources.publicIpv4('169.254.169.254')).toBe(false)
    expect(sources.publicIpv4('10.1.2.3')).toBe(false)
    expect(sources.publicIpv4('8.8.8.8')).toBe(true)
    await expect(sources.readPublicFeed('http://localhost/rss')).rejects.toThrow('HTTPS')
    await expect(sources.readPublicFeed('https://127.0.0.1/rss')).rejects.toThrow('Private')
  })
})
