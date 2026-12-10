import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { executeIntent } from '../src/lib/intent/engine'
import { demoProspects } from '../src/lib/intent/demo'
import { closeStore } from '../src/lib/intent/store'

const temporary = mkdtempSync(join(tmpdir(), 'intent-demo-'))
process.env.DEMAND_DATA_DIR = temporary
try {
  const targeting = executeIntent('save_targeting', { targeting_id: 'demo', name: 'Software founders', criteria: { titles: ['Founder'], industries: ['SaaS'] } })
  const plan = executeIntent('plan_intent_search', { request: 'Find software founders looking for outbound help', targeting_id: 'demo', keywords: ['outbound'], min_fit_score: 100 }) as { plan_id: string }
  const run = executeIntent('run_intent_search', { plan_id: plan.plan_id, records: demoProspects() }) as { run_id: string; results: { person_id: string }[] }
  const saved = executeIntent('save_intent_results', { run_id: run.run_id, list_id: 'demo-list', name: 'Example audience', person_ids: run.results.map(result => result.person_id) })
  const audience = executeIntent('get_intent_list', { list_id: 'demo-list' })
  console.log(JSON.stringify({ synthetic: true, targeting, plan, run, saved, audience, external_requests: 0, software_fee: 0, storage: 'temporary; removed after demo' }, null, 2))
} finally { closeStore(); rmSync(temporary, { recursive: true, force: true }) }
