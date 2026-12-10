import assert from 'node:assert/strict'
import { spawn, execFileSync, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { readFileSync, mkdtempSync, rmSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const root = process.cwd()
const testDirectory = mkdtempSync(resolve(tmpdir(), 'demand-agent-check-'))
const signal = { id: 'signal-1', person_id: 'person-1', type: 'hiring', text: 'Hiring sales engineers', occurred_at: '2026-12-10T12:00:00Z', source_url: 'https://example.org/posts/1' }
type Sample = { name: string; arguments: Record<string, unknown>; check: (result: any) => void }
const samples: Sample[] = [
  { name: 'get_capabilities', arguments: {}, check: data => assert.equal(data.features.length, 9) },
  { name: 'get_lead_feed', arguments: {}, check: data => { assert.equal(data.synthetic, true); assert.ok(data.leads.length) } },
  { name: 'get_watchlist', arguments: {}, check: data => { assert.equal(data.synthetic, true); assert.ok(data.watchlist.length) } },
  { name: 'import_records', arguments: { provider: 'fixture', records: [{ name: 'Example', title: 'CTO' }] }, check: data => { assert.equal(data.persisted, false); assert.equal(data.records[0].title, 'CTO') } },
  { name: 'score_icp', arguments: { records: [{ name: 'Example', title: 'CTO' }], criteria: { titles: ['CTO'] } }, check: data => assert.equal(data.records[0].icpScore, 100) },
  { name: 'find_signals', arguments: { signals: [signal], keywords: ['sales'] }, check: data => assert.equal(data.signals[0].source_url, signal.source_url) },
  { name: 'assess_contacts', arguments: { contacts: [{ person_id: 'person-1', email: 'example@example.org' }] }, check: data => assert.equal(data.contacts[0].assessment[0].status, 'unknown') },
  { name: 'draft_outreach', arguments: { person_name: 'Example', signal, channel: 'email', offer: 'Workflow help.', call_to_action: 'Want an overview?' }, check: data => { assert.equal(data.sent, false); assert.equal(data.signal_id, signal.id) } },
  { name: 'plan_sequence', arguments: { person_id: 'person-1', start_at: '2026-12-11T12:00:00Z', steps: [{ channel: 'email', delay_hours: 24, body: 'Draft only' }] }, check: data => { assert.equal(data.scheduled, false); assert.equal(data.steps.length, 1) } },
  { name: 'organize_inbox', arguments: { messages: [{ id: 'm1', person_id: 'person-1', channel: 'email', text: 'Please unsubscribe', received_at: '2026-12-10T12:00:00Z' }] }, check: data => assert.equal(data.messages[0].suppress_outreach, true) },
  { name: 'campaign_analytics', arguments: { events: [{ id: 'e1', person_id: 'person-1', channel: 'email', campaign: 'c1', sender: 's1', offer: 'o1', type: 'sent' }] }, check: data => { assert.equal(data.groups[0].sent_recipients, 1); assert.equal(data.groups[0].response_rate, 0) } },
]
const providerCall = { name: 'get_apify_dataset', arguments: { dataset_id: 'fixture-dataset', limit: 1 } }
const manifest = JSON.parse(readFileSync(resolve(root, 'agent-tools.json'), 'utf8'))
const intentNames = ['save_targeting', 'get_targeting', 'plan_intent_search', 'run_intent_search', 'get_intent_search', 'save_intent_results', 'get_intent_list']
const monitorNames = ['preview_intent_monitor', 'create_intent_monitor', 'update_intent_monitor', 'list_intent_monitors', 'pause_intent_monitor', 'resume_intent_monitor', 'run_intent_monitor_once', 'get_intent_monitor', 'list_intent_monitor_events', 'review_intent_monitor_event']
const profileNames = ['suggest_profiles', 'create_profile_tracker', 'update_profile_tracker', 'list_profile_trackers', 'get_profile_tracker', 'pause_profile_tracker', 'resume_profile_tracker', 'sync_profile_tracker_once', 'backfill_profile_tracker', 'get_profile_engagers', 'draft_engagement_outreach']
const expectedNames = [...samples.map(item => item.name), providerCall.name, ...intentNames, ...monitorNames, ...profileNames].sort()
assert.deepEqual(manifest.tools.map((tool: { name: string }) => tool.name).sort(), expectedNames)

function environment(fixture = false): Record<string, string> & { NODE_ENV: 'production' } {
  const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined))
  env.DEMAND_DATA_DIR = testDirectory
  env.DEMAND_MONITOR_SOURCES = ''
  env.DEMAND_PROFILE_SOURCES = ''
  env.APIFY_API_TOKEN = fixture ? 'fixture-token' : ''
  env.DEMAND_API_TOKEN = 'local-verification-token'
  if (fixture) {
    env.DEMAND_TEST_PROVIDER = 'fixture'
    env.NODE_OPTIONS = `${env.NODE_OPTIONS ?? ''} --require ${JSON.stringify(resolve(root, 'scripts/fixtures/apify.cjs'))}`
  }
  return { ...env, NODE_ENV: 'production' }
}

async function verifyIntent(call: (name: string, args: Record<string, unknown>) => Promise<any>) {
  await call('save_targeting', { targeting_id: 'smoke', name: 'Founders', criteria: { titles: ['Founder'] } })
  assert.equal((await call('get_targeting', { targeting_id: 'smoke' })).criteria.titles[0], 'Founder')
  const plan = await call('plan_intent_search', { request: 'Find founders looking for outbound help', targeting_id: 'smoke', keywords: ['outbound'], min_fit_score: 100 })
  assert.equal(plan.max_cost, 0)
  const run = await call('run_intent_search', { plan_id: plan.plan_id, records: [{ person_id: 'p-intent', name: 'Example Founder', title: 'Founder', signals: [{ id: 'e-intent', text: 'Looking for outbound help', published_at: new Date(Date.now() - 86400000).toISOString(), source_url: 'https://example.org/post' }] }] })
  assert.equal(run.results.length, 1)
  assert.equal((await call('get_intent_search', { run_id: run.run_id })).results[0].fit_score, 100)
  assert.equal((await call('save_intent_results', { run_id: run.run_id, list_id: 'smoke-list', name: 'Smoke audience', person_ids: ['p-intent'] })).outreach_sent, false)
  assert.equal((await call('get_intent_list', { list_id: 'smoke-list' })).total, 1)
}

async function verifyMonitor(call: (name: string, args: Record<string, unknown>) => Promise<any>) {
  const config = { name: 'Transport monitor', request: 'Find founders requesting outbound help', criteria: { titles: ['Founder'] }, keywords: ['outbound'], audience_id: 'monitor-verification-audience', min_fit_score: 100 }
  assert.equal((await call('preview_intent_monitor', { config })).paid_requests, false)
  const created = await call('create_intent_monitor', { config })
  const id = created.monitor_id
  assert.equal(created.status, 'paused')
  assert.ok((await call('list_intent_monitors', {})).total >= 1)
  assert.equal((await call('update_intent_monitor', { monitor_id: id, expected_revision: 1, config })).revision, 2)
  await call('resume_intent_monitor', { monitor_id: id })
  const record = (suffix: string, context: string) => ({ person_id: `m-${suffix}`, name: `Example ${suffix}`, title: 'Founder', profile_url: `https://example.org/monitor/${suffix}`, signals: [{ id: `signal-${suffix}`, text: 'We are looking for outbound help', context, published_at: new Date(Date.now() - 3600000).toISOString(), source_url: `https://example.org/monitor-post/${suffix}` }] })
  const run = await call('run_intent_monitor_once', { monitor_id: id, records: [record('direct', 'first_party'), record('uncertain', 'unknown')] })
  assert.equal(run.matched, 1); assert.equal(run.review, 1)
  const queue = await call('list_intent_monitor_events', { monitor_id: id, decision: 'review' })
  assert.equal((await call('review_intent_monitor_event', { monitor_id: id, event_id: queue.events[0].id, verdict: 'approve', reason: 'Verified original author and request in this fixture.' })).outreach_sent, false)
  assert.equal((await call('get_intent_monitor', { monitor_id: id })).pending_deliveries, 0)
  assert.equal((await call('pause_intent_monitor', { monitor_id: id })).status, 'paused')
}

async function verifyProfiles(call: (name: string, args: Record<string, unknown>) => Promise<any>) {
  const author = 'https://example.org/creators/transport'
  const config = { name: 'Transport profile tracker', profile_urls: [author], criteria: { titles: ['Founder'] }, topic_keywords: ['outbound'], audience_id: 'profile-verification' }
  const suggested = await call('suggest_profiles', { request: 'Find outbound creators', criteria: config.criteria, topic_keywords: config.topic_keywords, candidates: [{ profile_url: author, topics: ['outbound'] }] })
  assert.equal(suggested.candidates[0].audience_fit_score, null)
  const row = await call('create_profile_tracker', { config }), args = { tracker_id: row.tracker_id }
  assert.equal(row.status, 'paused')
  assert.ok((await call('list_profile_trackers', {})).total >= 1)
  assert.equal((await call('update_profile_tracker', { ...args, expected_revision: 1, config })).revision, 2)
  await call('resume_profile_tracker', args)
  const batch = { observed_at: new Date(Date.now() - 1000).toISOString(), posts: [{ post_id: 'p', author_profile_url: author, post_url: 'https://example.org/posts/transport', text: 'Outbound discussion', published_at: new Date(Date.now() - 86400000).toISOString(), engagements: [{ kind: 'reaction', reaction_type: 'like', engager: { engager_id: 'transport', name: 'Example Founder', title: 'Founder', profile_url: 'https://example.org/people/transport' } }] }] }
  assert.equal((await call('sync_profile_tracker_once', { ...args, batch })).updates, 1)
  assert.equal((await call('backfill_profile_tracker', { ...args, since: new Date(Date.now() - 7 * 86400000).toISOString(), batch })).updates, 0)
  const engagers = await call('get_profile_engagers', args)
  assert.equal(engagers.total, 1); assert.equal(engagers.engagers[0].explicit_intent, null)
  const draft = await call('draft_engagement_outreach', { ...args, person_id: engagers.engagers[0].person_id, channel: 'email', offer: 'A free checklist.', call_to_action: 'Interested?' })
  assert.equal(draft.sent, false); assert.match(draft.body, /your like/)
  assert.equal((await call('get_profile_tracker', args)).pending_audience_updates, 0)
  assert.equal((await call('pause_profile_tracker', args)).status, 'paused')
}

async function verifyMcp(fixture = false) {
  const client = new Client({ name: 'public-install-verification', version: '1.0.0' })
  try {
    // Match the README's npm --prefix configuration, launched outside the checkout.
    await client.connect(new StdioClientTransport({ command: 'npm', args: ['--prefix', root, 'run', 'mcp', '--silent'], cwd: resolve(root, '..'), env: environment(fixture) }))
    const list = await client.listTools()
    assert.deepEqual(list.tools.map(tool => tool.name).sort(), expectedNames)
    assert.deepEqual(list.tools, manifest.tools)
    if (fixture) {
      const result = await client.callTool(providerCall)
      assert.ok(!result.isError)
      const value = JSON.parse((result.content as { text: string }[])[0].text)
      assert.equal(value.records[0].name, 'Fixture Person')
      assert.equal(value.next_offset, 1)
    } else {
      for (const sample of samples) {
        const result = await client.callTool({ name: sample.name, arguments: sample.arguments })
        assert.ok(!result.isError, sample.name)
        sample.check(JSON.parse((result.content as { text: string }[])[0].text))
      }
      await verifyIntent(async (name, args) => {
        const result = await client.callTool({ name, arguments: args })
        assert.ok(!result.isError, name)
        return JSON.parse((result.content as { text: string }[])[0].text)
      })
      await verifyMonitor(async (name, args) => {
        const result = await client.callTool({ name, arguments: args })
        assert.ok(!result.isError, name)
        return JSON.parse((result.content as { text: string }[])[0].text)
      })
      await verifyProfiles(async (name, args) => {
        const result = await client.callTool({ name, arguments: args }); assert.ok(!result.isError, name)
        return JSON.parse((result.content as { text: string }[])[0].text)
      })
      const provider = await client.callTool(providerCall)
      assert.equal(provider.isError, true)
      assert.match((provider.content as { text: string }[])[0].text, /APIFY_API_TOKEN/)
      const invalid = await client.callTool({ name: 'score_icp', arguments: {} })
      assert.equal(invalid.isError, true)
    }
  } finally { await client.close() }
  console.log(fixture ? 'MCP: Apify success path passed with test-only provider fixture (no live API call)' : 'MCP: all 39 non-billable tools, 40-tool discovery, missing provider credentials and invalid inputs passed')
}

async function availablePort() {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const port = address.port
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  return port
}
async function stop(child: ChildProcess) {
  if (child.exitCode !== null) return
  const exited = once(child, 'exit')
  const timer = setTimeout(() => child.kill('SIGKILL'), 3000)
  child.kill('SIGTERM')
  await exited
  clearTimeout(timer)
}
async function verifyHttp(fixture = false) {
  const port = await availablePort()
  cpSync(resolve(root, 'public'), resolve(root, '.next/standalone/public'), { recursive: true })
  cpSync(resolve(root, '.next/static'), resolve(root, '.next/standalone/.next/static'), { recursive: true })
  const child = spawn(process.execPath, ['.next/standalone/server.js'], { cwd: root, env: { ...environment(fixture), PORT: String(port), HOSTNAME: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout?.on('data', chunk => { output = (output + chunk).slice(-4000) })
  child.stderr?.on('data', chunk => { output = (output + chunk).slice(-4000) })
  const base = `http://127.0.0.1:${port}`
  const post = (call: unknown, auth = true) => fetch(`${base}/api/tools`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer local-verification-token' } : {}) }, body: JSON.stringify(call) })
  try {
    let ready = false
    for (let attempt = 0; attempt < 100; attempt++) {
      if (child.exitCode !== null) throw new Error(`HTTP server exited: ${output}`)
      try { const response = await fetch(`${base}/api/tools`); if (response.ok) { ready = true; break } } catch { /* wait for startup */ }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.ok(ready, `HTTP startup timed out: ${output}`)
    if (fixture) {
      const response = await post(providerCall)
      assert.equal(response.status, 200)
      assert.equal((await response.json()).result.records[0].name, 'Fixture Person')
    } else {
      const discovery = await (await fetch(`${base}/api/tools`)).json()
      assert.deepEqual(discovery.tools, manifest.tools)
      const openapi = await (await fetch(`${base}/api/openapi.json`)).json()
      assert.equal(openapi.paths['/api/tools'].post.requestBody.content['application/json'].schema.oneOf.length, expectedNames.length)
      for (const path of ['/llms.txt', '/.well-known/agent.json']) assert.equal((await fetch(base + path)).status, 200)
      assert.equal((await post({ name: 'get_capabilities', arguments: {} }, false)).status, 401)
      for (const sample of samples) {
        const response = await post({ name: sample.name, arguments: sample.arguments })
        assert.equal(response.status, 200, sample.name)
        sample.check((await response.json()).result)
      }
      await verifyIntent(async (name, args) => {
        const response = await post({ name, arguments: args })
        assert.equal(response.status, 200, name)
        return (await response.json()).result
      })
      await verifyMonitor(async (name, args) => {
        const response = await post({ name, arguments: args })
        assert.equal(response.status, 200, name)
        return (await response.json()).result
      })
      await verifyProfiles(async (name, args) => {
        const response = await post({ name, arguments: args }); assert.equal(response.status, 200, name)
        return (await response.json()).result
      })
      assert.equal((await post({ name: 'score_icp', arguments: {} })).status, 400)
      const provider = await post(providerCall)
      assert.equal(provider.status, 400)
      assert.match((await provider.json()).error, /APIFY_API_TOKEN/)
    }
  } finally { await stop(child) }
  console.log(fixture ? 'HTTP: Apify fixture success path passed (no live API call)' : 'HTTP: all 39 non-billable tools, discovery/OpenAPI, agent files, auth and validation passed')
}

function verifyCli() {
  const execute = (args: string[], input?: string) => JSON.parse(execFileSync('npm', ['--prefix', root, 'run', 'tool', '--silent', '--', ...args], { cwd: resolve(root, '..'), env: environment(), encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }))
  assert.equal(execute(['--list']).tools.length, expectedNames.length)
  assert.equal(execute(['plan_intent_search', '--stdin'], JSON.stringify({ request: 'Find outbound help requests', keywords: ['outbound'] })).result.max_cost, 0)
  const demo = JSON.parse(execFileSync('npm', ['--prefix', root, 'run', 'demo:intent', '--silent'], { cwd: resolve(root, '..'), env: environment(), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }))
  assert.equal(demo.synthetic, true)
  assert.equal(demo.run.matched, 1)
  assert.equal(demo.audience.total, 1)
  const monitorDemo = JSON.parse(execFileSync('npm', ['--prefix', root, 'run', 'demo:monitor', '--silent'], { cwd: resolve(root, '..'), env: environment(), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }))
  assert.equal(monitorDemo.duplicate_check.new_events, 0)
  assert.equal(monitorDemo.audience.total, 2)
  const profileDemo = JSON.parse(execFileSync('npm', ['--prefix', root, 'run', 'demo:profiles', '--silent'], { cwd: resolve(root, '..'), env: environment(), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }))
  assert.equal(profileDemo.synthetic, true); assert.equal(profileDemo.removed.retractions, 2); assert.equal(profileDemo.draft.sent, false)
  const tick = JSON.parse(execFileSync('npm', ['--prefix', root, 'run', 'monitor:worker', '--silent', '--', '--once'], { cwd: resolve(root, '..'), env: environment(), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }))
  assert.ok(Array.isArray(tick.runs))
  console.log('CLI: schema discovery, stdin planning, synthetic search/monitor/profile demos and worker --once passed')
}

async function main() {
  verifyCli()
  await verifyMcp()
  await verifyMcp(true)
  if (process.argv.includes('--http')) { await verifyHttp(); await verifyHttp(true) }
  console.log('Verified all 40 tools. Apify success is mocked; live access still requires an operator account/token.')
}
main().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => rmSync(testDirectory, { recursive: true, force: true }))
