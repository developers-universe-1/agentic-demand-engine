import { profileSchemas, type ProfileTool } from '../profiles/schemas'
import { executeProfile, profileDescriptions, profileMutations } from '../profiles/engine'
import { monitorSchemas, type MonitorTool } from '../monitor/schemas'
import { executeMonitor, monitorDescriptions, monitorMutations } from '../monitor/engine'
import { intentSchemas, type IntentTool } from '../intent/schemas'
import { executeIntent, intentDescriptions, intentMutations } from '../intent/engine'
import { features, agentSelection } from '../features'
import { z } from 'zod'
import { workflowSchemas, workflowDescriptions, executeWorkflow, type WorkflowName } from './workflows'
import { mockLeads, mockWatchlist } from '../demo'

const record = z.object({
  name: z.string().max(300), title: z.string().max(300).optional(),
  company: z.string().max(300).optional(), industry: z.string().max(300).optional(),
  companySize: z.string().max(100).optional(), email: z.string().max(320).optional(),
  linkedinUrl: z.string().max(2000).optional(),
}).strict()
const criteria = z.object({
  titles: z.array(z.string().min(1).max(100)).max(50).default([]),
  industries: z.array(z.string().min(1).max(100)).max(50).default([]),
  companySizes: z.array(z.string().min(1).max(100)).max(50).default([]),
}).strict()

export const schemas = {
  ...workflowSchemas,
  ...intentSchemas,
  ...monitorSchemas,
  ...profileSchemas,
  get_capabilities: z.object({}).strict(),
  get_lead_feed: z.object({}).strict(),
  get_watchlist: z.object({}).strict(),
  score_icp: z.object({ records: z.array(record).min(1).max(500), criteria }).strict(),
  import_records: z.object({ provider: z.string().min(1).max(100), records: z.array(record).min(1).max(500) }).strict(),
  get_apify_dataset: z.object({ dataset_id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/), offset: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(500).default(100) }).strict(),
}
export type ToolName = keyof typeof schemas
const descriptions: Record<ToolName, string> = {
  ...workflowDescriptions,
  ...intentDescriptions,
  ...monitorDescriptions,
  ...profileDescriptions,
  get_capabilities: 'List implemented GTM workflow features, tool names and integration limits. No external calls.',
  get_lead_feed: 'Read the synthetic demo lead feed. No live monitoring or verified contacts.',
  get_watchlist: 'Read the synthetic demo watchlist. Does not start monitoring.',
  score_icp: 'Score supplied records locally against explicit title, industry and company-size criteria. No LLM or paid API.',
  import_records: 'Validate and return normalized JSON records from any provider. Stateless; does not persist or enrich data.',
  get_apify_dataset: 'Read one page of an existing Apify dataset with the operator token. Does not run Actors. May incur provider usage costs.',
}
export const toolDefinitions = Object.entries(schemas).map(([name, schema]) => ({
  name, description: descriptions[name as ToolName], inputSchema: z.toJSONSchema(schema, { io: 'input' }),
  annotations: { readOnlyHint: !intentMutations.has(name) && !monitorMutations.has(name) && !profileMutations.has(name), destructiveHint: ['update_intent_monitor', 'update_profile_tracker'].includes(name), idempotentHint: !['plan_intent_search', 'create_intent_monitor', 'update_intent_monitor', 'run_intent_monitor_once', 'create_profile_tracker', 'update_profile_tracker', 'sync_profile_tracker_once', 'backfill_profile_tracker'].includes(name), openWorldHint: ['get_apify_dataset', 'run_intent_monitor_once', 'sync_profile_tracker_once', 'backfill_profile_tracker'].includes(name) },
}))

export async function executeTool(name: string, input: unknown) {
  if (!Object.hasOwn(schemas, name)) throw new Error('Unknown tool')
  if (Object.hasOwn(profileSchemas, name)) return executeProfile(name as ProfileTool, input)
  if (Object.hasOwn(monitorSchemas, name)) return executeMonitor(name as MonitorTool, input)
  if (Object.hasOwn(intentSchemas, name)) return executeIntent(name as IntentTool, input)
  if (Object.hasOwn(workflowSchemas, name)) return executeWorkflow(name as WorkflowName, input)
  const args = schemas[name as ToolName].parse(input)
  switch (name) {
    case 'get_capabilities': return { license: 'MIT', features, selection: agentSelection, software_fee: 0, persistence: 'Intent Search, Intent Monitor and Profile Tracking use local SQLite; other tools are stateless', provider_costs: 'optional; billed by provider' }
    case 'get_lead_feed': return { mode: 'demo', synthetic: true, leads: mockLeads }
    case 'get_watchlist': return { mode: 'demo', synthetic: true, watchlist: mockWatchlist }
    case 'import_records': {
      const data = schemas.import_records.parse(args)
      return { source: data.provider, records: data.records, persisted: false, contacts_verified: false }
    }
    case 'score_icp': {
      const { records, criteria: filters } = schemas.score_icp.parse(args)
      const groups = [['title', filters.titles], ['industry', filters.industries], ['companySize', filters.companySizes]] as const
      const active = groups.filter(([, values]) => values.length)
      if (!active.length) throw new Error('Provide at least one ICP criterion')
      return { method: 'equal-weight case-insensitive substring matching', records: records.map(lead => {
        const matched = active.filter(([field, values]) => values.some(value => lead[field]?.toLowerCase().includes(value.toLowerCase()))).map(([field]) => field)
        return { ...lead, icpScore: Math.round(100 * matched.length / active.length), matched, missing: active.filter(([field]) => !lead[field]).map(([field]) => field) }
      }) }
    }
    case 'get_apify_dataset': {
      if (!process.env.APIFY_API_TOKEN) throw new Error('Configure APIFY_API_TOKEN on the server')
      const data = schemas.get_apify_dataset.parse(args)
      const url = new URL(`https://api.apify.com/v2/datasets/${data.dataset_id}/items`)
      url.search = new URLSearchParams({ format: 'json', clean: 'true', limit: String(data.limit), offset: String(data.offset) }).toString()
      const response = await fetch(url, { headers: { Authorization: `Bearer ${process.env.APIFY_API_TOKEN}` }, signal: AbortSignal.timeout(15000), redirect: 'error', cache: 'no-store' })
      if (!response.ok) throw new Error(`Apify returned HTTP ${response.status}`)
      const items: unknown = await response.json()
      if (!Array.isArray(items)) throw new Error('Apify did not return an array')
      return { source: 'apify', dataset_id: data.dataset_id, offset: data.offset, limit: data.limit, records: items, next_offset: items.length === data.limit ? data.offset + items.length : null, untrusted_data: true }
    }
  }
}
