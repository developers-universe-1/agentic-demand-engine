import { randomUUID } from 'node:crypto'
import { monitorSchemas, monitorSpec, type MonitorSpec, type MonitorTool, type MonitorRecord } from './schemas'
import { collectSource, sourceRegistry, type MonitorSource } from './sources'
import { monitorDb, requireMonitor, configOf, type MonitorRow, type EventBody, type EventRow } from './storage'
import { canonicalUrl, evaluate, excluded, hash } from './evaluate'
import { drainMonitorDeliveries, removeOwnedResults } from './delivery'
export const monitorDescriptions: Record<MonitorTool, string> = {
  preview_intent_monitor: 'Validate monitor rules, show source availability and wording suggestions. No writes or source collection; sources must be registered by the operator.',
  create_intent_monitor: 'Save a paused, persistent monitor for supplied records or registered JSON/RSS feeds. No collection starts until resumed and a worker runs.',
  update_intent_monitor: 'Replace monitor rules using expected_revision, pause it, invalidate in-flight work, and recheck exclusions. Does not start collection.',
  list_intent_monitors: 'List persistent monitors and schedules with pagination.',
  pause_intent_monitor: 'Pause collection/delivery and invalidate in-flight work. No messages are sent.',
  resume_intent_monitor: 'Activate a monitor so an operator-run worker may poll configured free JSON/RSS sources. No paid adapters or sending are supported.',
  run_intent_monitor_once: 'Run one active monitor with optional supplied records or its operator-registered file/RSS sources. Persists decisions, cursors and an audience-delivery outbox. May read public HTTPS feeds.',
  get_intent_monitor: 'Read monitor configuration, schedules, source health, pending delivery count and recent run summaries.',
  list_intent_monitor_events: 'Read matched, review, rejected or blocked evidence with reasons and audience-delivery status.',
  review_intent_monitor_event: 'Approve or reject an ambiguous evidence event with an explicit reason. Exclusions and monitor revision still apply; approval only queues local audience delivery.',
}
export const monitorMutations = new Set(Object.keys(monitorSchemas).filter(name => !['preview_intent_monitor', 'list_intent_monitors', 'get_intent_monitor', 'list_intent_monitor_events'].includes(name)))
export async function preview(config: MonitorSpec) {
  if (config.min_fit_score > 0 && !Object.values(config.criteria).some(values => values.length)) throw new Error('A minimum fit score requires buyer criteria')
  if (new Set(config.source_ids).size !== config.source_ids.length) throw new Error('Monitor source IDs must be unique')
  if (config.deep_lookback_hours < config.lookback_hours) throw new Error('Deep lookback must be at least the normal lookback')
  const registry = await sourceRegistry()
  const sources = config.source_ids.map(id => {
    const source = registry.find(item => item.id === id)
    return { id, available: Boolean(source), type: source?.type ?? 'unconfigured', category: source?.category, network: source?.type === 'rss' }
  })
  const suggestions: string[] = []
  if (config.request.split(/\s+/).length < 5 || config.keywords.every(term => term.length < 4)) suggestions.push('Specify a buyer and concrete moment, such as a first-person request to replace a tool, instead of a broad topic.')
  if (!sources.length) suggestions.push('No recurring sources selected. Supply records for a one-off check or ask the operator to register a local JSON/RSS feed.')
  if (sources.some(source => !source.available)) suggestions.push('Unconfigured sources cannot be enabled. Register them on the server before resuming.')
  return { config, sources, suggestions, classifier: 'explainable context rules with a review queue; no semantic model', software_fee: 0, paid_requests: false, source_cost: 'No paid data adapter is supported. Operator-hosted files and public feeds may still have infrastructure or source access costs.' }
}
function summary(row: MonitorRow) { return { monitor_id: row.id, revision: row.revision, status: row.status, config: configOf(row), next_due: new Date(row.next_due).toISOString(), next_deep_due: new Date(row.next_deep_due).toISOString(), lease_until: row.lease_until ? new Date(row.lease_until).toISOString() : null, last_run_at: row.last_run_at ? new Date(row.last_run_at).toISOString() : null, last_error: row.last_error } }
export const LEASE_MS = 120000
export function acquireMonitorLease(id: string, now = Date.now(), onlyIfDue = false) {
  const token = randomUUID()
  const result = monitorDb().prepare("UPDATE monitors SET lease_token=?,lease_until=? WHERE id=? AND status='active' AND lease_until<=? AND (?=0 OR next_due<=? OR next_deep_due<=?)").run(token, now + LEASE_MS, id, now, onlyIfDue ? 1 : 0, now, now)
  return result.changes ? token : undefined
}
interface SourceState { cursor: number; failures: number; next_retry: number }
interface Batch { source_id: string; records: MonitorRecord[]; since: number; skipped: number; previous: SourceState; error?: string }
export async function runMonitor(id: string, supplied?: MonitorRecord[], options: { onlyIfDue?: boolean; now?: number } = {}) {
  const started = options.now ?? Date.now()
  const token = acquireMonitorLease(id, started, options.onlyIfDue)
  if (!token) {
    const row = requireMonitor(id)
    if (row.status !== 'active') throw new Error('Monitor is paused; resume it before running')
    return { monitor_id: id, status: 'busy_or_not_due', new_events: 0 }
  }
  const row = requireMonitor(id), config = configOf(row), runId = randomUUID()
  const deep = row.next_deep_due <= started
  const batches: Batch[] = []
  const deferredSources: string[] = []
  try {
    const registry = supplied ? [] : await sourceRegistry()
    const ids = supplied ? ['supplied'] : config.source_ids
    for (const sourceId of ids) {
      const state = monitorDb().prepare('SELECT cursor,failures,next_retry FROM monitor_source_state WHERE monitor_id=? AND revision=? AND source_id=?').get(id, row.revision, sourceId) as SourceState | undefined
      const previous = state ?? { cursor: 0, failures: 0, next_retry: 0 }
      if (!supplied && previous.next_retry > started) { deferredSources.push(sourceId); continue }
      const base = started - (deep ? config.deep_lookback_hours : config.lookback_hours) * 3600000
      const since = deep || !previous.cursor ? base : Math.max(base, previous.cursor - config.overlap_hours * 3600000)
      try {
        const source = registry.find(item => item.id === sourceId)
        if (!supplied && !source) throw new Error('Source is not registered by the operator')
        const collected = supplied ? { records: supplied, skipped: 0 } : await collectSource(source as MonitorSource)
        batches.push({ source_id: sourceId, ...collected, since, previous })
      } catch (error) { batches.push({ source_id: sourceId, records: [], skipped: 0, since, previous, error: error instanceof Error ? error.message : 'Collection failed' }) }
    }
    const result = monitorDb().transaction(() => {
      const current = requireMonitor(id)
      if (current.lease_token !== token || current.revision !== row.revision || current.status !== 'active' || current.lease_until <= Date.now()) return { monitor_id: id, status: 'superseded', new_events: 0 }
      let newEvents = 0, matched = 0, review = 0, processed = 0
      for (const batch of batches) {
        if (batch.error) {
          const failures = batch.previous.failures + 1
          monitorDb().prepare('INSERT INTO monitor_source_state(monitor_id,revision,source_id,cursor,failures,next_retry,last_error) VALUES(?,?,?,?,?,?,?) ON CONFLICT(monitor_id,revision,source_id) DO UPDATE SET failures=excluded.failures,next_retry=excluded.next_retry,last_error=excluded.last_error').run(id, row.revision, batch.source_id, batch.previous.cursor, failures, started + Math.min(24 * 3600000, 60000 * 2 ** Math.min(failures, 10)), batch.error)
          continue
        }
        let cursor = batch.previous.cursor
        for (const record of batch.records) for (const signal of record.signals) {
          const published = Date.parse(signal.published_at)
          if (published < batch.since || published > started) continue
          cursor = Math.max(cursor, published)
          const eventId = hash(`${row.revision}\0${canonicalUrl(signal.source_url)}\0${signal.text.trim().toLowerCase().replace(/\s+/g, ' ')}`)
          if (monitorDb().prepare('SELECT 1 FROM monitor_events WHERE monitor_id=? AND id=?').get(id, eventId)) continue
          processed++
          const evaluation = evaluate(config, record, signal, batch.source_id, started)
          const body: EventBody = { record: { ...record, signals: [signal] }, signal, result: evaluation.result, reason: evaluation.reason }
          const delivery = evaluation.decision === 'matched' ? 'pending' : 'not_queued'
          monitorDb().prepare('INSERT INTO monitor_events(id,monitor_id,revision,source_id,decision,delivery,created_at,body) VALUES(?,?,?,?,?,?,?,?)').run(eventId, id, row.revision, batch.source_id, evaluation.decision, delivery, started, JSON.stringify(body))
          if (evaluation.decision === 'matched') { monitorDb().prepare("INSERT INTO monitor_outbox(monitor_id,event_id,revision,state) VALUES(?,?,?,'pending')").run(id, eventId, row.revision); matched++ }
          if (evaluation.decision === 'review') review++
          newEvents++
        }
        monitorDb().prepare('INSERT INTO monitor_source_state(monitor_id,revision,source_id,cursor,failures,next_retry,last_success,last_error) VALUES(?,?,?,?,0,0,?,NULL) ON CONFLICT(monitor_id,revision,source_id) DO UPDATE SET cursor=excluded.cursor,failures=0,next_retry=0,last_success=excluded.last_success,last_error=NULL').run(id, row.revision, batch.source_id, cursor, started)
      }
      const failures = batches.filter(batch => batch.error)
      const unhealthy = monitorDb().prepare('SELECT next_retry FROM monitor_source_state WHERE monitor_id=? AND revision=? AND failures>0').all(id, row.revision) as { next_retry: number }[]
      const nextDue = Math.min(started + config.interval_minutes * 60000, ...unhealthy.filter(state => state.next_retry > started).map(state => state.next_retry))
      const nextDeep = deep ? Math.min(started + config.deep_interval_hours * 3600000, ...unhealthy.filter(state => state.next_retry > started).map(state => state.next_retry)) : row.next_deep_due
      const output = { run_id: runId, monitor_id: id, revision: row.revision, status: unhealthy.length ? 'partial' : config.source_ids.length || supplied ? 'complete' : 'no_sources', deep, processed, new_events: newEvents, matched, review, deferred_sources: deferredSources, source_failures: failures.map(batch => ({ source_id: batch.source_id, error: batch.error })), skipped_source_entries: batches.reduce((n, batch) => n + batch.skipped, 0), external_requests: supplied ? 0 : batches.filter(batch => registry.find(source => source.id === batch.source_id)?.type === 'rss').length }
      monitorDb().prepare('INSERT INTO monitor_runs(id,monitor_id,created_at,body) VALUES(?,?,?,?)').run(runId, id, started, JSON.stringify(output))
      monitorDb().prepare('UPDATE monitors SET next_due=?,next_deep_due=?,last_run_at=?,last_error=?,lease_token=NULL,lease_until=0 WHERE id=? AND lease_token=?').run(nextDue, nextDeep, started, unhealthy.length ? 'One or more sources failed; inspect source health' : null, id, token)
      return output
    })()
    const delivered = drainMonitorDeliveries(id)
    return { ...result, ...delivered, outreach_sent: false }
  } catch (error) {
    monitorDb().prepare('UPDATE monitors SET lease_token=NULL,lease_until=0,last_error=?,next_due=?,next_deep_due=max(next_deep_due,?) WHERE id=? AND lease_token=?').run(error instanceof Error ? error.message : 'Monitor run failed', started + 60000, started + 60000, id, token)
    throw error
  }
}
export async function tickMonitors() {
  const ids = monitorDb().prepare("SELECT id FROM monitors WHERE status='active' ORDER BY min(next_due,next_deep_due) LIMIT 100").all() as { id: string }[]
  const results: unknown[] = []
  for (const { id } of ids) {
    try { drainMonitorDeliveries(id); results.push(await runMonitor(id, undefined, { onlyIfDue: true })) }
    catch (error) { results.push({ monitor_id: id, status: 'error', error: error instanceof Error ? error.message : 'Monitor failed' }) }
  }
  return results
}
export async function executeMonitor(name: MonitorTool, input: unknown): Promise<unknown> {
  switch (name) {
    case 'preview_intent_monitor': return preview(monitorSchemas.preview_intent_monitor.parse(input).config)
    case 'create_intent_monitor': {
      const { config } = monitorSchemas.create_intent_monitor.parse(input)
      const details = await preview(config)
      const id = randomUUID(), now = Date.now()
      monitorDb().prepare("INSERT INTO monitors(id,revision,status,config,next_due,next_deep_due,lease_until) VALUES(?,1,'paused',?,?,?,0)").run(id, JSON.stringify(config), now, now)
      return { ...summary(requireMonitor(id)), preview: details }
    }
    case 'update_intent_monitor': {
      const data = monitorSchemas.update_intent_monitor.parse(input)
      await preview(data.config)
      return monitorDb().transaction(() => {
        const row = requireMonitor(data.monitor_id)
        if (row.revision !== data.expected_revision) throw new Error('Monitor revision changed; read the latest configuration before editing')
        removeOwnedResults(row, configOf(row).audience_id !== data.config.audience_id)
        monitorDb().prepare("UPDATE monitors SET revision=revision+1,status='paused',config=?,next_due=?,next_deep_due=?,lease_token=NULL,lease_until=0 WHERE id=?").run(JSON.stringify(data.config), Date.now(), Date.now(), row.id)
        const updated = requireMonitor(row.id)
        removeOwnedResults(updated)
        const events = monitorDb().prepare('SELECT * FROM monitor_events WHERE monitor_id=?').all(row.id) as EventRow[]
        for (const event of events) {
          const body = JSON.parse(event.body) as EventBody
          const reason = excluded(data.config, body.record, body.result?.person_id) || (data.config.exclude_keywords.some(word => body.signal.text.toLowerCase().includes(word.toLowerCase())) ? 'excluded wording' : undefined)
          if (reason) { body.reason = reason; monitorDb().prepare("UPDATE monitor_events SET decision='blocked',delivery='cancelled',body=? WHERE monitor_id=? AND id=?").run(JSON.stringify(body), row.id, event.id) }
        }
        monitorDb().prepare("UPDATE monitor_outbox SET state='cancelled' WHERE monitor_id=? AND state='pending'").run(row.id)
        monitorDb().prepare("UPDATE monitor_events SET delivery='cancelled' WHERE monitor_id=? AND delivery='pending'").run(row.id)
        return summary(updated)
      })()
    }
    case 'pause_intent_monitor': {
      const { monitor_id: id } = monitorSchemas.pause_intent_monitor.parse(input)
      requireMonitor(id)
      monitorDb().prepare("UPDATE monitors SET status='paused',lease_token=NULL,lease_until=0 WHERE id=?").run(id)
      return summary(requireMonitor(id))
    }
    case 'resume_intent_monitor': {
      const { monitor_id: id } = monitorSchemas.resume_intent_monitor.parse(input)
      const details = await preview(configOf(requireMonitor(id)))
      if (details.sources.some(source => !source.available)) throw new Error('Register all selected source IDs before resuming')
      monitorDb().prepare("UPDATE monitors SET status='active',next_due=? WHERE id=?").run(Date.now(), id)
      return summary(requireMonitor(id))
    }
    case 'run_intent_monitor_once': {
      const data = monitorSchemas.run_intent_monitor_once.parse(input)
      return runMonitor(data.monitor_id, data.records)
    }
    case 'get_intent_monitor': {
      const { monitor_id: id } = monitorSchemas.get_intent_monitor.parse(input)
      const row = requireMonitor(id)
      return { ...summary(row), source_health: monitorDb().prepare('SELECT source_id,cursor,failures,next_retry,last_success,last_error FROM monitor_source_state WHERE monitor_id=? AND revision=?').all(id, row.revision), pending_deliveries: (monitorDb().prepare("SELECT count(*) AS n FROM monitor_outbox WHERE monitor_id=? AND state='pending'").get(id) as { n: number }).n, recent_runs: (monitorDb().prepare('SELECT body FROM monitor_runs WHERE monitor_id=? ORDER BY created_at DESC LIMIT 10').all(id) as { body: string }[]).map(item => JSON.parse(item.body)) }
    }
    case 'list_intent_monitors': {
      const { offset, limit } = monitorSchemas.list_intent_monitors.parse(input)
      const total = (monitorDb().prepare('SELECT count(*) AS n FROM monitors').get() as { n: number }).n
      const rows = monitorDb().prepare('SELECT * FROM monitors ORDER BY next_due,id LIMIT ? OFFSET ?').all(limit, offset) as MonitorRow[]
      return { monitors: rows.map(summary), total, next_offset: offset + limit < total ? offset + limit : null }
    }
    case 'list_intent_monitor_events': {
      const data = monitorSchemas.list_intent_monitor_events.parse(input)
      requireMonitor(data.monitor_id)
      const where = data.decision ? 'monitor_id=? AND decision=?' : 'monitor_id=?'
      const args = data.decision ? [data.monitor_id, data.decision] : [data.monitor_id]
      const total = (monitorDb().prepare(`SELECT count(*) AS n FROM monitor_events WHERE ${where}`).get(...args) as { n: number }).n
      const rows = monitorDb().prepare(`SELECT * FROM monitor_events WHERE ${where} ORDER BY created_at DESC,id LIMIT ? OFFSET ?`).all(...args, data.limit, data.offset) as EventRow[]
      return { events: rows.map(({ body, ...row }) => ({ ...row, ...JSON.parse(body) })), total, next_offset: data.offset + data.limit < total ? data.offset + data.limit : null }
    }
    case 'review_intent_monitor_event': {
      const data = monitorSchemas.review_intent_monitor_event.parse(input)
      monitorDb().transaction(() => {
        const row = requireMonitor(data.monitor_id)
        const event = monitorDb().prepare('SELECT * FROM monitor_events WHERE monitor_id=? AND id=?').get(row.id, data.event_id) as EventRow | undefined
        if (!event) throw new Error('Monitor event not found')
        if (event.revision !== row.revision) throw new Error('Event belongs to an older monitor revision; recheck evidence with the current rules')
        const body = JSON.parse(event.body) as EventBody
        if (data.verdict === 'approve' && (excluded(configOf(row), body.record, body.result?.person_id) || !body.result || event.decision === 'blocked')) throw new Error('Excluded or unqualified evidence cannot be approved')
        if (event.delivery === 'delivered' && data.verdict === 'reject') throw new Error('Evidence was already delivered. Add an exclusion to remove monitor-owned audience entries instead.')
        body.reviewer_reason = data.reason
        const decision = data.verdict === 'approve' ? 'matched' : 'rejected'
        const delivery = data.verdict === 'approve' && event.delivery !== 'delivered' ? 'pending' : event.delivery === 'delivered' ? 'delivered' : 'cancelled'
        monitorDb().prepare('UPDATE monitor_events SET decision=?,delivery=?,body=? WHERE monitor_id=? AND id=?').run(decision, delivery, JSON.stringify(body), row.id, event.id)
        monitorDb().prepare('INSERT INTO monitor_outbox(monitor_id,event_id,revision,state) VALUES(?,?,?,?) ON CONFLICT(monitor_id,event_id) DO UPDATE SET state=excluded.state').run(row.id, event.id, row.revision, delivery === 'pending' ? 'pending' : delivery)
      })()
      return { monitor_id: data.monitor_id, event_id: data.event_id, verdict: data.verdict, ...drainMonitorDeliveries(data.monitor_id), outreach_sent: false }
    }
  }
}
