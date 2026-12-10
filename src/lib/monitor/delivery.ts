import { getDocument, putDocument } from '../intent/store'
import type { IntentResult } from '../intent/engine'
import { configOf, monitorDb, requireMonitor, type EventBody, type EventRow, type MonitorRow } from './storage'
import { excluded, canonicalUrl } from './evaluate'
type OwnedResult = IntentResult & { monitor_ids?: string[]; monitor_raw_person_id?: string; monitor_company_domain?: string }
interface Audience { list_id: string; name: string; updated_at: string; results: OwnedResult[] }
export function removeOwnedResults(row: MonitorRow, all = false) {
  const config = configOf(row)
  const audience = getDocument<Audience>('list', config.audience_id)
  if (!audience) return
  let changed = false
  audience.results = audience.results.flatMap(result => {
    if (!result.monitor_ids?.includes(row.id)) return [result]
    const record = { person_id: result.monitor_raw_person_id ?? result.person_id, profile_url: result.profile_url, company: result.company, company_domain: result.monitor_company_domain }
    if (!all && !excluded(config, record, result.person_id) && !result.evidence.some(item => config.exclude_keywords.some(word => item.text.toLowerCase().includes(word.toLowerCase())))) return [result]
    changed = true
    const owners = result.monitor_ids.filter(id => id !== row.id)
    return owners.length ? [{ ...result, monitor_ids: owners }] : []
  })
  if (!changed) return
  audience.updated_at = new Date().toISOString()
  putDocument('list', config.audience_id, audience)
}
export function drainMonitorDeliveries(monitorId: string) {
  return monitorDb().transaction(() => {
    const row = requireMonitor(monitorId)
    if (row.status !== 'active') return { delivered: 0 }
    const config = configOf(row)
    const pending = monitorDb().prepare("SELECT e.* FROM monitor_events e JOIN monitor_outbox o ON o.monitor_id=e.monitor_id AND o.event_id=e.id WHERE o.monitor_id=? AND o.state='pending' ORDER BY e.created_at,e.id LIMIT 500").all(monitorId) as EventRow[]
    if (!pending.length) return { delivered: 0 }
    removeOwnedResults(row)
    const audience = getDocument<Audience>('list', config.audience_id) ?? { list_id: config.audience_id, name: config.name, updated_at: '', results: [] }
    let audienceChanged = false
    let delivered = 0
    for (const event of pending) {
      const body = JSON.parse(event.body) as EventBody
      const reason = excluded(config, body.record, body.result?.person_id)
      if (event.revision !== row.revision || reason || event.decision !== 'matched') {
        monitorDb().prepare("UPDATE monitor_outbox SET state='cancelled' WHERE monitor_id=? AND event_id=?").run(row.id, event.id)
        monitorDb().prepare("UPDATE monitor_events SET delivery='cancelled' WHERE monitor_id=? AND id=?").run(row.id, event.id)
        continue
      }
      if (!body.result) continue
      const index = audience.results.findIndex(person => person.person_id === body.result!.person_id || Boolean(person.profile_url && body.result!.profile_url && canonicalUrl(person.profile_url) === canonicalUrl(body.result!.profile_url)))
      if (index < 0 && audience.results.length >= 500) continue // Keep durable outbox pending until capacity/configuration changes.
      const existing = index < 0 ? undefined : audience.results[index]
      // Explicitly saved/manual list entries are never overwritten or removed by a monitor.
      if (!existing || existing.monitor_ids) {
        const evidence = [...body.result.evidence, ...(existing?.evidence ?? [])].filter((item, index, values) => values.findIndex(value => value.source_url === item.source_url && value.text === item.text) === index).slice(0, 20)
        const result: OwnedResult = { ...body.result, evidence, monitor_ids: [...new Set([...(existing?.monitor_ids ?? []), row.id])], monitor_raw_person_id: body.record.person_id, monitor_company_domain: body.record.company_domain }
        if (index < 0) audience.results.push(result); else audience.results[index] = result
        audience.updated_at = new Date().toISOString()
        audienceChanged = true
      }
      monitorDb().prepare("UPDATE monitor_outbox SET state='delivered' WHERE monitor_id=? AND event_id=?").run(row.id, event.id)
      monitorDb().prepare("UPDATE monitor_events SET delivery='delivered' WHERE monitor_id=? AND id=?").run(row.id, event.id)
      delivered++
    }
    if (audienceChanged) putDocument('list', config.audience_id, audience)
    return { delivered }
  })()
}
