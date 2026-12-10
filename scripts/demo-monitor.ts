import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { executeMonitor, tickMonitors } from '../src/lib/monitor/engine'
import { executeIntent } from '../src/lib/intent/engine'
import { closeStore } from '../src/lib/intent/store'
const temporary = mkdtempSync(join(tmpdir(), 'monitor-demo-'))
process.env.DEMAND_DATA_DIR = temporary
process.env.DEMAND_MONITOR_SOURCES = join(temporary, 'sources.json')
const record = (id: string, text: string, hours = 1) => ({ person_id: id, name: `Fictitious ${id}`, title: 'Founder', industry: 'SaaS', profile_url: `https://example.org/people/${id}`, signals: [{ id: `post-${id}`, text, source_url: `https://example.org/posts/${id}`, published_at: new Date(Date.now() - hours * 3600000).toISOString(), source: 'import', context: 'first_party' }] })
async function main() {
  const file = join(temporary, 'feed.json')
  writeFileSync(process.env.DEMAND_MONITOR_SOURCES!, JSON.stringify([{ id: 'demo-feed', type: 'file', label: 'Synthetic source', path: file }]))
  writeFileSync(file, JSON.stringify([record('buyer', 'We are looking for outbound help'), record('advert', 'We offer outbound services, buy now'), record('old', 'We are looking for outbound help', 1000)]))
  const config = { name: 'Founder requests', request: 'Find software founders asking for outbound help', criteria: { titles: ['Founder'], industries: ['SaaS'] }, keywords: ['outbound'], source_ids: ['demo-feed'], audience_id: 'demo-audience', min_fit_score: 100 }
  const created = await executeMonitor('create_intent_monitor', { config }) as { monitor_id: string }
  await executeMonitor('resume_intent_monitor', { monitor_id: created.monitor_id })
  const first = await tickMonitors()
  const original = JSON.parse(readFileSync(file, 'utf8'))
  original.push(record('second-buyer', 'I am seeking outbound recommendations'))
  writeFileSync(file, JSON.stringify(original))
  const second = await executeMonitor('run_intent_monitor_once', { monitor_id: created.monitor_id })
  const repeat = await executeMonitor('run_intent_monitor_once', { monitor_id: created.monitor_id }) as { new_events: number }
  assert.equal(repeat.new_events, 0)
  const audience = executeIntent('get_intent_list', { list_id: 'demo-audience' }) as { total: number }
  assert.equal(audience.total, 2)
  await executeMonitor('pause_intent_monitor', { monitor_id: created.monitor_id })
  console.log(JSON.stringify({ synthetic: true, first_worker_tick: first, second_check: second, duplicate_check: repeat, audience, status: 'paused', external_requests: 0, storage: 'temporary; removed after demo' }, null, 2))
}
main().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => { closeStore(); rmSync(temporary, { recursive: true, force: true }) })
