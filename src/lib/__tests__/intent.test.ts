import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { executeIntent } from '../intent/engine'
import { closeStore } from '../intent/store'
import { executeTool, toolDefinitions } from '../tools'
import { demoProspects } from '../intent/demo'
let directory: string
const previous = process.env.DEMAND_DATA_DIR
beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'intent-unit-')); process.env.DEMAND_DATA_DIR = directory })
afterEach(() => { closeStore(); rmSync(directory, { recursive: true, force: true }); if (previous === undefined) delete process.env.DEMAND_DATA_DIR; else process.env.DEMAND_DATA_DIR = previous })
const plan = (args: object = {}) => executeIntent('plan_intent_search', { request: 'Find founders looking for outbound help', keywords: ['outbound'], criteria: { titles: ['Founder'], industries: ['SaaS'] }, min_fit_score: 100, ...args }) as { plan_id: string; keywords: string[] }

describe('persistent local Intent Search', () => {
  it('persists targeting across database connections', () => {
    executeIntent('save_targeting', { targeting_id: 'founders', name: 'Founders', criteria: { titles: ['Founder'] } })
    closeStore()
    expect(executeIntent('get_targeting', { targeting_id: 'founders' })).toMatchObject({ criteria: { titles: ['Founder'] } })
    expect(executeIntent('plan_intent_search', { request: 'Find outbound help requests', keywords: ['outbound'], targeting_id: 'founders' })).toMatchObject({ max_cost: 0, external_requests: 0, criteria: { titles: ['Founder'] } })
  })
  it('keeps evidence, excludes stale/negative signals, and applies buyer filters', () => {
    const run = executeIntent('run_intent_search', { plan_id: plan().plan_id, records: demoProspects() })
    expect(run).toMatchObject({ processed: 4, matched: 1, results: [{ person_id: 'demo-founder', fit_score: 100, evidence: [{ source_url: 'https://example.org/posts/request-1', intent_categories: ['seeking_help'] }] }] })
  })
  it('returns the same run on retries and rejects changed input for that plan', () => {
    const planId = plan().plan_id
    const records = demoProspects()
    const first = executeIntent('run_intent_search', { plan_id: planId, records })
    closeStore()
    expect(executeIntent('run_intent_search', { plan_id: planId, records })).toMatchObject({ ...JSON.parse(JSON.stringify(first)), cached: true })
    expect(() => executeIntent('run_intent_search', { plan_id: planId, records: [] })).toThrow('different records')
  })
  it('saves selected audiences idempotently and reads them after reconnecting', () => {
    const id = plan().plan_id
    executeIntent('run_intent_search', { plan_id: id, records: demoProspects() })
    const selection = { run_id: id, list_id: 'audience', name: 'Audience', person_ids: ['demo-founder'] }
    executeIntent('save_intent_results', selection)
    executeIntent('save_intent_results', selection)
    closeStore()
    expect(executeIntent('get_intent_list', { list_id: 'audience' })).toMatchObject({ total: 1, next_offset: null })
    expect(() => executeIntent('save_intent_results', { ...selection, person_ids: ['missing-person'] })).toThrow('absent')
  })
  it('rejects ambiguous requests, invalid time ranges, and fit thresholds without criteria', () => {
    expect(() => executeIntent('plan_intent_search', { request: 'Find some people' })).toThrow('keywords')
    expect(() => plan({ since: '2026-12-11T00:00:00Z', until: '2026-12-10T00:00:00Z' })).toThrow('since')
    expect(() => plan({ criteria: {} })).toThrow('buyer criteria')
    expect(plan({ request: 'People asking about "outbound"', keywords: [] }).keywords).toEqual(['outbound'])
  })
  it('does not treat matching topics alone as evidence of intent or infer missing fit', () => {
    const records = demoProspects().slice(0, 1)
    records[0].signals[0].text = 'An essay about outbound marketing'
    const id = plan().plan_id
    expect(executeIntent('run_intent_search', { plan_id: id, records })).toMatchObject({ matched: 0 })
    const other = plan({ criteria: {}, min_fit_score: 0 }).plan_id
    expect(executeIntent('run_intent_search', { plan_id: other, records: demoProspects().slice(0, 1) })).toMatchObject({ results: [{ fit_score: null }] })
  })
  it('filters future/excluded evidence and rejects duplicate person identities without committing a run', () => {
    const id = plan().plan_id
    const records = demoProspects().slice(0, 1)
    expect(() => executeIntent('run_intent_search', { plan_id: id, records: [records[0], records[0]] })).toThrow('Duplicate person_id')
    records[0].signals[0].published_at = '2099-01-01T00:00:00Z'
    expect(executeIntent('run_intent_search', { plan_id: id, records })).toMatchObject({ matched: 0 })
  })
  it('exposes shared tools with accurate mutation annotations and no network requests', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('No network allowed'))
    try {
      const result = await executeTool('plan_intent_search', { request: 'Hiring founders', keywords: ['hiring'] })
      expect(result).toMatchObject({ source_mode: 'supplied_records', max_cost: 0 })
      expect(fetchMock).not.toHaveBeenCalled()
      expect(toolDefinitions.find(tool => tool.name === 'plan_intent_search')?.annotations).toMatchObject({ readOnlyHint: false, idempotentHint: false })
      expect(toolDefinitions.find(tool => tool.name === 'get_intent_list')?.annotations).toMatchObject({ readOnlyHint: true })
    } finally { fetchMock.mockRestore() }
  })
})
