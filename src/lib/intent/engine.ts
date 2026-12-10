import { createHash, randomUUID } from 'node:crypto'
import { database, getDocument, putDocument } from './store'
import { criteriaSchema, intentSchemas, type Criteria, type IntentTool, type Prospect } from './schemas'

export const intentDescriptions: Record<IntentTool, string> = {
  save_targeting: 'Save or replace a reusable buyer targeting profile in local SQLite. Does not collect data.',
  get_targeting: 'Read a saved buyer targeting profile from local SQLite.',
  plan_intent_search: 'Create and persist a zero-cost local search plan from a request and explicit filters or limited phrase rules. Shows interpreted criteria. No external calls.',
  run_intent_search: 'Search up to 500 supplied prospects against a saved plan, rank intent and buyer fit, retain evidence, and persist the run. No live collection or paid requests. Repeated identical inputs return the saved run.',
  get_intent_search: 'Read a page of saved Intent Search results, scores, reasons and original evidence.',
  save_intent_results: 'Save selected results to a persistent local audience list without duplicates. Does not send outreach.',
  get_intent_list: 'Read a page of a saved local audience list with evidence and scores.',
}
export const intentMutations = new Set(['save_targeting', 'plan_intent_search', 'run_intent_search', 'save_intent_results'])
const intentPatterns = [
  { category: 'seeking_help', regex: /\b(looking for|seeking|in search of|need help|need an? |recommend(?:ation)?s?)\b/i },
  { category: 'switching_tools', regex: /\b(switch(?:ing)?|replac(?:e|ing|ement)|alternatives? to|evaluating)\b/i },
  { category: 'hiring', regex: /\b(hiring|recruiting|open role|looking to hire)\b/i },
  { category: 'problem_statement', regex: /\b(struggling|frustrated|broken|bottleneck|pain point)\b/i },
]
const negative = /\b(not|never|no longer)\s+(?:currently\s+)?(?:looking|seeking|hiring|switching|replacing|interested|evaluating|struggling)\b|\bdo(?:es)?n['’]?t need\b/i
interface Plan {
  plan_id: string; created_at: string; request: string; criteria: Criteria; keywords: string[]; exclude_keywords: string[];
  sources: string[]; since: string; until: string; min_fit_score: number; min_intent_score: number; limit: number;
  interpretation: string; source_mode: 'supplied_records'; max_cost: 0; currency: 'USD'; external_requests: 0;
}
export interface IntentResult {
  person_id: string; name: string; profile_url?: string; title?: string; company?: string;
  fit_score: number | null; intent_score: number; rank_score: number; fit_reasons: string[];
  evidence: { id: string; text: string; source_url: string; published_at: string; collected_at: string; source: string; intent_categories: string[]; matched_keywords: string[]; intent_score: number }[];
}
interface Run { run_id: string; plan_id: string; status: 'complete'; created_at: string; input_hash: string; processed: number; matched: number; truncated: boolean; results: IntentResult[] }
interface Audience { list_id: string; name: string; updated_at: string; results: IntentResult[] }
function required<T>(kind: string, id: string): T {
  const value = getDocument<T>(kind, id)
  if (!value) throw new Error(`${kind} not found: ${id}`)
  return value
}
export function scoreBuyerFit(record: Pick<Prospect, 'title' | 'industry' | 'companySize'>, filters: Criteria) {
  const groups = [['title', filters.titles], ['industry', filters.industries], ['companySize', filters.companySizes]] as const
  const active = groups.filter(([, values]) => values.length)
  const reasons = active.filter(([field, values]) => values.some(value => record[field]?.toLowerCase().includes(value.toLowerCase()))).map(([field]) => field)
  return { score: active.length ? Math.round(100 * reasons.length / active.length) : null, reasons }
}
function page<T>(results: T[], offset: number, limit: number) {
  return { results: results.slice(offset, offset + limit), total: results.length, offset, next_offset: offset + limit < results.length ? offset + limit : null }
}
export function executeIntent(name: IntentTool, input: unknown): unknown {
  switch (name) {
    case 'save_targeting': {
      const data = intentSchemas.save_targeting.parse(input)
      putDocument('targeting', data.targeting_id, data)
      return { ...data, persisted: true }
    }
    case 'get_targeting': return required('targeting', intentSchemas.get_targeting.parse(input).targeting_id)
    case 'plan_intent_search': {
      const data = intentSchemas.plan_intent_search.parse(input)
      const saved = data.targeting_id ? required<{ criteria: Criteria }>('targeting', data.targeting_id) : undefined
      const criteria = data.criteria ?? saved?.criteria ?? criteriaSchema.parse({})
      const quoted = [...data.request.matchAll(/["“]([^"”]+)["”]/g)].map(match => match[1].trim()).filter(Boolean)
      const inferred = intentPatterns.flatMap(pattern => { const match = data.request.match(pattern.regex); return match ? [match[0].trim()] : [] })
      const keywords = intentSchemas.plan_intent_search.shape.keywords.parse(data.keywords.length ? data.keywords : quoted.length ? quoted : inferred)
      if (!keywords.length) throw new Error('Provide keywords interpreted by your agent, or quote the phrase to search. Arbitrary natural language is not parsed automatically.')
      const until = data.until ?? new Date().toISOString()
      const since = data.since ?? new Date(Date.parse(until) - 30 * 86400000).toISOString()
      if (Date.parse(since) > Date.parse(until)) throw new Error('since must be at or before until')
      if (data.min_fit_score > 0 && !Object.values(criteria).some(values => values.length)) throw new Error('A minimum fit score requires buyer criteria')
      const plan: Plan = { plan_id: randomUUID(), created_at: new Date().toISOString(), request: data.request, criteria, keywords, exclude_keywords: data.exclude_keywords, sources: data.sources, since, until, min_fit_score: data.min_fit_score, min_intent_score: data.min_intent_score, limit: data.limit, interpretation: data.keywords.length ? 'caller-supplied structured filters; review before running' : 'limited phrase rules; buyer criteria are never inferred', source_mode: 'supplied_records', max_cost: 0, currency: 'USD', external_requests: 0 }
      putDocument('plan', plan.plan_id, plan)
      return plan
    }
    case 'run_intent_search': {
      const data = intentSchemas.run_intent_search.parse(input)
      const inputHash = createHash('sha256').update(JSON.stringify(data.records)).digest('hex')
      return database().transaction(() => {
        const plan = required<Plan>('plan', data.plan_id)
        const existing = getDocument<Run>('run', plan.plan_id)
        if (existing) {
          if (existing.input_hash !== inputHash) throw new Error('This plan already ran with different records. Create a new plan to search a different batch.')
          return { ...existing, cached: true }
        }
        const seen = new Set<string>()
        const now = new Date().toISOString()
        const results: IntentResult[] = []
        for (const record of data.records) {
          if (seen.has(record.person_id)) throw new Error(`Duplicate person_id: ${record.person_id}. Merge signals before running.`)
          seen.add(record.person_id)
          const match = scoreBuyerFit(record, plan.criteria)
          if (plan.min_fit_score > 0 && (match.score === null || match.score < plan.min_fit_score)) continue
          const evidenceSeen = new Set<string>()
          const evidence: IntentResult['evidence'] = []
          for (const item of record.signals) {
            if (evidenceSeen.has(item.id)) continue
            evidenceSeen.add(item.id)
            const timestamp = Date.parse(item.published_at)
            if (timestamp < Date.parse(plan.since) || timestamp > Date.parse(plan.until) || timestamp > Date.parse(now)) continue
            if (plan.sources.length && !plan.sources.includes(item.source)) continue
            const content = item.text.toLowerCase()
            if (negative.test(item.text) || plan.exclude_keywords.some(word => content.includes(word.toLowerCase()))) continue
            const matchedKeywords = plan.keywords.filter(word => content.includes(word.toLowerCase()))
            const categories = intentPatterns.filter(pattern => pattern.regex.test(item.text)).map(pattern => pattern.category)
            if (!matchedKeywords.length || !categories.length) continue
            const ageDays = (Date.parse(plan.until) - timestamp) / 86400000
            const intentScore = Math.min(100, 60 + Math.round(20 * matchedKeywords.length / plan.keywords.length) + Math.max(0, Math.round(20 * (1 - ageDays / 30))))
            if (intentScore < plan.min_intent_score) continue
            evidence.push({ ...item, collected_at: now, intent_categories: categories, matched_keywords: matchedKeywords, intent_score: intentScore })
          }
          if (!evidence.length) continue
          evidence.sort((a, b) => b.intent_score - a.intent_score || Date.parse(b.published_at) - Date.parse(a.published_at))
          const intentScore = evidence[0].intent_score
          results.push({ person_id: record.person_id, name: record.name, profile_url: record.profile_url, title: record.title, company: record.company, fit_score: match.score, intent_score: intentScore, rank_score: match.score === null ? intentScore : Math.round(match.score * 0.5 + intentScore * 0.5), fit_reasons: match.reasons, evidence })
        }
        results.sort((a, b) => b.rank_score - a.rank_score || a.person_id.localeCompare(b.person_id))
        const run: Run = { run_id: plan.plan_id, plan_id: plan.plan_id, status: 'complete', created_at: now, input_hash: inputHash, processed: data.records.length, matched: results.length, truncated: results.length > plan.limit, results: results.slice(0, plan.limit) }
        putDocument('run', run.run_id, run)
        return { ...run, cached: false }
      })()
    }
    case 'get_intent_search': {
      const data = intentSchemas.get_intent_search.parse(input)
      const { results, input_hash: _hash, ...run } = required<Run>('run', data.run_id)
      return { ...run, ...page(results, data.offset, data.limit) }
    }
    case 'save_intent_results': {
      const data = intentSchemas.save_intent_results.parse(input)
      return database().transaction(() => {
        const run = required<Run>('run', data.run_id)
        if (data.person_ids.some(id => !run.results.some(person => person.person_id === id))) throw new Error('Selection contains a person absent from this run')
        const existing = getDocument<Audience>('list', data.list_id)
        const merged = new Map((existing?.results ?? []).map(result => [result.person_id, result]))
        for (const result of run.results) if (data.person_ids.includes(result.person_id)) merged.set(result.person_id, result)
        if (merged.size > 500) throw new Error('A local audience list supports up to 500 people')
        const audience: Audience = { list_id: data.list_id, name: data.name, updated_at: new Date().toISOString(), results: [...merged.values()] }
        putDocument('list', data.list_id, audience)
        return { list_id: data.list_id, total: merged.size, persisted: true, outreach_sent: false }
      })()
    }
    case 'get_intent_list': {
      const data = intentSchemas.get_intent_list.parse(input)
      const { results, ...audience } = required<Audience>('list', data.list_id)
      return { ...audience, ...page(results, data.offset, data.limit) }
    }
  }
}
