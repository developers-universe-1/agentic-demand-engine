import { canonicalUrl } from '../monitor/evaluate'
import { scoreBuyerFit } from '../intent/engine'
import { profileDb, readPerson, type ClaimRow, type ClaimBody, type PostRow, type PersonBody } from './storage'
import type { TrackerConfig, Engager } from './schemas'
export interface ProfileEvidence {
  engagement_key: string; kind: 'comment' | 'reaction'; state: 'active' | 'removed' | 'conflicting'; reaction_type?: string;
  comment_text?: string; comment_url?: string; post_url: string; post_text: string; post_text_at_observation: string; post_published_at: string; author_profile_url: string;
  occurred_at: string | null; first_observed_at: string; last_observed_at: string; recency_basis: 'occurred_at' | 'first_observed_at';
  qualified: boolean; reason: string; strength: number; explicit_intent: { quote: string; source_url: string; method: string } | null;
  source_ids: string[];
}
export interface ProfileEngagerView {
  person_id: string; kind: 'profile_engager'; attributes: Partial<Engager>; attribute_observed_at: Record<string, string>;
  fit_score: number | null; engagement_strength: number; decision: 'qualified' | 'unqualified' | 'review' | 'inactive' | 'excluded';
  fit_reasons: string[]; reasons: string[]; evidence: ProfileEvidence[]; explicit_intent: ProfileEvidence['explicit_intent']; rank_score: number;
}
function normalizeDomain(value: string) { return value.toLowerCase().replace(/^www\./, '').replace(/\.$/, '') }
export function profileExclusion(config: TrackerConfig, id: string, attributes: Partial<Engager>, aliases: string[] = []) {
  if (config.exclude_person_ids.some(value => value === id || value === attributes.engager_id || aliases.includes(value))) return 'excluded person'
  if (attributes.profile_url && config.exclude_profiles.some(value => canonicalUrl(value) === canonicalUrl(attributes.profile_url!))) return 'excluded profile'
  if (attributes.company && config.exclude_companies.some(value => value.trim().toLowerCase() === attributes.company!.trim().toLowerCase())) return 'excluded company'
  if (attributes.company_domain && config.exclude_company_domains.some(value => normalizeDomain(attributes.company_domain!) === normalizeDomain(value) || normalizeDomain(attributes.company_domain!).endsWith(`.${normalizeDomain(value)}`))) return 'excluded company domain'
  return undefined
}
// Compare evidence about the engagement, not provider-local IDs or profile fields.
function claimMeaning(row: ClaimRow) {
  const { engagement, post_text } = JSON.parse(row.body) as ClaimBody
  return JSON.stringify({ state: row.state, kind: engagement.kind, reaction_type: engagement.reaction_type ?? null, comment_text: engagement.comment_text ?? null, occurred_at: engagement.occurred_at ?? null, post_text })
}
function firstActiveObservation(claims: ClaimRow[]) {
  const lastRemoval = Math.max(-Infinity, ...claims.filter(claim => claim.state === 'removed').map(claim => claim.observed_at))
  const active = claims.filter(claim => claim.state === 'active' && claim.observed_at > lastRemoval)
  // A new provider observing an existing event must not renew unknown occurrence time.
  return active.length ? Math.min(...active.map(claim => claim.first_observed_at > lastRemoval ? claim.first_observed_at : claim.observed_at)) : claims[0].first_observed_at
}
export function scoreProfilePerson(trackerId: string, config: TrackerConfig, personId: string, now = Date.now()): ProfileEngagerView {
  const db = profileDb(), person: PersonBody = readPerson(personId)
  const attributes = { ...person.attributes }
  for (const key of ['title', 'company', 'industry', 'companySize', 'company_domain'] as const) if ((person.attribute_times[key] ?? 0) < now - config.max_profile_age_days * 86400000) delete attributes[key]
  const aliases = (db.prepare('SELECT external_id FROM profile_person_aliases WHERE person_id=?').all(personId) as { external_id: string }[]).map(alias => alias.external_id)
  const blocked = profileExclusion(config, personId, person.attributes, aliases)
  const fit = scoreBuyerFit(attributes, config.criteria)
  const rows = db.prepare('SELECT * FROM profile_claims WHERE tracker_id=? AND person_id=? ORDER BY observed_at DESC,event_key,source_id').all(trackerId, personId) as ClaimRow[]
  const applicable = rows.filter(row => row.source_id === 'supplied' || config.source_ids.includes(row.source_id))
  const grouped = new Map<string, ClaimRow[]>()
  for (const row of applicable) grouped.set(row.event_key, [...(grouped.get(row.event_key) ?? []), row])
  const evidence: ProfileEvidence[] = []
  let dissent = false
  for (const [key, claims] of grouped) {
    const newest = claims[0], body = JSON.parse(newest.body) as ClaimBody
    const current = claims.filter(claim => claim.observed_at === newest.observed_at)
    const conflict = new Set(current.map(claimMeaning)).size > 1
    const postRow = db.prepare('SELECT * FROM profile_posts WHERE tracker_id=? AND post_key=?').get(trackerId, newest.post_key) as PostRow
    const post = JSON.parse(postRow.body)
    const active = newest.state === 'active' && !conflict && !post.deleted
    const firstObserved = firstActiveObservation(claims)
    const event = body.engagement
    const timestamp = event.occurred_at ? Date.parse(event.occurred_at) : firstObserved
    let reason = !active ? conflict ? 'conflicting source claims' : 'engagement removed or post deleted' : ''
    if (!config.profile_urls.some(url => canonicalUrl(url) === canonicalUrl(post.author_profile_url))) reason = 'post author is no longer tracked'
    if (Date.parse(post.published_at) < now - 90 * 86400000 || timestamp < now - config.engagement_window_days * 86400000) reason = 'outside the evidence window'
    const matchesTopic = !config.topic_keywords.length || config.topic_keywords.some(word => post.text.toLowerCase().includes(word.toLowerCase()))
    if (active && body.post_text !== post.text) reason = 'post edited since this engagement snapshot; recheck its context'
    if (!matchesTopic) reason = 'post does not match configured topics'
    const comment = event.kind === 'comment' ? event.comment_text ?? '' : ''
    const negative = /\b(disagree|not interested|do not recommend|don't recommend|no thanks|incorrect|you are wrong)\b|\b(not|never|no longer)\s+(?:currently\s+)?(looking|seeking|switching|replacing|interested)\b|\b(do not|does not|don['’]?t|doesn['’]?t)\s+(need|want)\b/i.test(comment)
    const advert = /\b(we offer|buy now|book our demo|our services|sponsored)\b/i.test(comment)
    if (active && !reason && negative) { dissent = true; reason = 'negative or dissenting comment requires human review' }
    if (active && !reason && advert) reason = 'promotional comment is not positive engagement evidence'
    const explicit = active && !reason && event.kind === 'comment' && !negative && !advert && /\b(i|we|my|our)\b|^(looking for|seeking|can anyone)/i.test(comment) && /\b(looking for|need help|seeking|recommendation|recommendations|switching|replacing)\b/i.test(comment) && (!config.topic_keywords.length || config.topic_keywords.some(word => comment.toLowerCase().includes(word.toLowerCase()))) ? { quote: comment, source_url: event.comment_url ?? post.post_url, method: 'comment-only request heuristic; human review required, not a buying probability' } : null
    const ageDays = Math.max(0, (now - timestamp) / 86400000)
    const strength = active && !reason ? Math.min(100, (event.kind === 'comment' ? 50 : 20) + Math.max(0, Math.round(20 * (1 - ageDays / config.engagement_window_days))) + (config.topic_keywords.length ? 10 : 0)) : 0
    evidence.push({ engagement_key: key, kind: event.kind, state: conflict ? 'conflicting' : active ? 'active' : 'removed', reaction_type: event.reaction_type, comment_text: event.kind === 'comment' ? comment : undefined, comment_url: event.comment_url, post_url: post.post_url, post_text: post.text, post_text_at_observation: body.post_text, post_published_at: post.published_at, author_profile_url: post.author_profile_url, occurred_at: event.occurred_at ?? null, first_observed_at: new Date(firstObserved).toISOString(), last_observed_at: new Date(newest.observed_at).toISOString(), recency_basis: event.occurred_at ? 'occurred_at' : 'first_observed_at', qualified: active && !reason, reason: reason || 'observed engagement; attention is not purchase intent', strength, explicit_intent: explicit, source_ids: claims.map(claim => claim.source_id) })
  }
  evidence.sort((a, b) => b.strength - a.strength || a.engagement_key.localeCompare(b.engagement_key))
  const valid = evidence.filter(item => item.qualified)
  const distinctPosts = new Set(valid.map(item => item.post_url)).size
  const strength = valid.length ? Math.min(100, valid[0].strength + Math.min(20, Math.max(0, distinctPosts - 1) * 10)) : 0
  const reasons: string[] = []
  if (blocked) reasons.push(blocked)
  if (fit.score === null || fit.score < config.min_fit_score) reasons.push('buyer fit is missing or below threshold')
  if (strength < config.min_engagement_score || !valid.length) reasons.push('no eligible engagement above threshold')
  if (dissent) reasons.push('dissenting comment present; not auto-qualified for outreach')
  const conflict = evidence.some(item => item.state === 'conflicting' && item.reason === 'conflicting source claims')
  if (conflict) reasons.push('conflicting provider snapshots need review')
  const decision = blocked ? 'excluded' : dissent || conflict ? 'review' : !evidence.some(item => item.state === 'active') ? 'inactive' : reasons.length ? 'unqualified' : 'qualified'
  return { person_id: personId, kind: 'profile_engager', attributes, attribute_observed_at: Object.fromEntries(Object.entries(person.attribute_times).map(([field, time]) => [field, new Date(time).toISOString()])), fit_score: fit.score, fit_reasons: fit.reasons, engagement_strength: strength, decision, reasons, evidence, explicit_intent: valid.find(item => item.explicit_intent)?.explicit_intent ?? null, rank_score: Math.round(((fit.score ?? 0) + strength) / 2) }
}
