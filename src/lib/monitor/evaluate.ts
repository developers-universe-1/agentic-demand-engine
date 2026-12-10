import { createHash } from 'node:crypto'
import { scoreBuyerFit, type IntentResult } from '../intent/engine'
import type { MonitorSpec, MonitorRecord, MonitorSignal } from './schemas'
import type { Decision } from './storage'
export function hash(value: string) { return createHash('sha256').update(value).digest('hex') }
export function canonicalUrl(value: string) {
  const url = new URL(value)
  url.hash = ''
  for (const key of [...url.searchParams.keys()]) if (/^utm_|^(ref|fbclid|gclid)$/i.test(key)) url.searchParams.delete(key)
  url.searchParams.sort()
  return url.toString().replace(/\/$/, '')
}
export function personId(record: MonitorRecord, source: string) { return `monp-${hash(record.profile_url ? canonicalUrl(record.profile_url) : `${source}:${record.person_id}`)}` }
function domain(value: string) { return value.trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '') }
export function excluded(config: MonitorSpec, record: Pick<MonitorRecord, 'person_id' | 'profile_url' | 'company' | 'company_domain'>, canonicalId?: string) {
  if (config.exclude_person_ids.some(id => id === record.person_id || id === canonicalId)) return 'excluded person'
  if (record.profile_url && config.exclude_profiles.some(url => canonicalUrl(url) === canonicalUrl(record.profile_url!))) return 'excluded profile'
  if (record.company && config.exclude_companies.some(name => name.trim().toLowerCase() === record.company!.trim().toLowerCase())) return 'excluded company'
  if (record.company_domain && config.exclude_company_domains.some(value => domain(record.company_domain!) === domain(value) || domain(record.company_domain!).endsWith(`.${domain(value)}`))) return 'excluded company domain'
  return undefined
}
export function evaluate(config: MonitorSpec, record: MonitorRecord, signal: MonitorSignal, source: string, now: number): { decision: Decision; reason: string; result?: IntentResult } {
  const canonicalId = personId(record, source)
  const blocked = excluded(config, record, canonicalId)
  if (blocked) return { decision: 'blocked', reason: blocked }
  const text = signal.text.toLowerCase()
  if (config.exclude_keywords.some(word => text.includes(word.toLowerCase()))) return { decision: 'blocked', reason: 'excluded wording' }
  const matched = config.keywords.filter(word => text.includes(word.toLowerCase()))
  if (!matched.length) return { decision: 'rejected', reason: 'no intent keyword match' }
  if (/\b(not|never|no longer)\s+(?:currently\s+)?(looking|seeking|hiring|switching|replacing|interested|evaluating)\b|\bdo(?:es)?n['’]?t need\b/i.test(signal.text)) return { decision: 'rejected', reason: 'negative intent statement' }
  if (/\b(sponsored|buy now|book our demo|we offer|our services|on behalf of|our client|my client)\b/i.test(signal.text) || (config.intent_mode === 'buyer_request' && /\b(apply now|job description|they are|they're|according to|reports that)\b/i.test(signal.text))) return { decision: 'rejected', reason: 'advertising, recruitment or third-party wording for this intent mode' }
  const buyerCategories = [
    [/\b(looking for|seeking|need help|recommend(?:ation)?s?|in search of)\b/i, 'help_request'],
    [/\b(switch(?:ing)?|replac(?:e|ing|ement)|alternatives? to|evaluating)\b/i, 'switching_tools'],
    [/\b(struggling|frustrated|broken|bottleneck|pain point)\b/i, 'problem_statement'],
  ] as const
  const companyCategories = [
    [/\b(hiring|recruiting|open role|looking to hire)\b/i, 'company_hiring'],
    [/\b(raised|funding|secured investment|series [a-f])\b/i, 'company_funding'],
    [/\b(launch(?:ed|ing)?|expanding|expansion|opening)\b/i, 'company_event'],
  ] as const
  const categories = (config.intent_mode === 'company_event' ? companyCategories : buyerCategories).filter(([pattern]) => pattern.test(signal.text)).map(([, category]) => category)
  if (!categories.length) return { decision: 'rejected', reason: 'topic mention without the configured buying moment' }
  const fit = scoreBuyerFit(record, config.criteria)
  if (config.min_fit_score > 0 && (fit.score === null || fit.score < config.min_fit_score)) return { decision: 'rejected', reason: 'below minimum buyer fit or missing buyer attributes' }
  const age = (now - Date.parse(signal.published_at)) / 86400000
  const score = Math.min(100, 60 + Math.round(20 * matched.length / config.keywords.length) + Math.max(0, Math.round(20 * (1 - age / 30))))
  if (score < config.min_intent_score) return { decision: 'rejected', reason: 'below minimum intent score' }
  const result: IntentResult = { person_id: canonicalId, name: record.name, profile_url: record.profile_url, title: record.title, company: record.company, fit_score: fit.score, fit_reasons: fit.reasons, intent_score: score, rank_score: fit.score === null ? score : Math.round((fit.score + score) / 2), evidence: [{ id: signal.id, text: signal.text, source_url: signal.source_url, published_at: signal.published_at, collected_at: new Date(now).toISOString(), source: signal.source, intent_categories: categories, matched_keywords: matched, intent_score: score }] }
  const firstPerson = /\b(i|we|our|my)\b|^(looking for|seeking|need help|can anyone|does anyone)/i.test(signal.text.trim())
  const context = config.intent_mode === 'company_event' ? signal.context === 'company_event' : signal.context === 'first_party'
  return context && firstPerson ? { decision: 'matched', reason: 'explicit context declaration plus matching first-party wording; rule-based', result } : { decision: 'review', reason: 'matching signal needs context/author review; no semantic model was run', result }
}
