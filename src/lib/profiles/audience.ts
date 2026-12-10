import { getDocument, putDocument } from '../intent/store'
import { canonicalUrl } from '../monitor/evaluate'
import { profileDb, requireTracker, trackerSpec } from './storage'
import { scoreProfilePerson, type ProfileEngagerView } from './scoring'
interface Contribution { person_id: string; kind: 'profile_engager'; name: string; profile_url?: string; title?: string; company?: string; fit_score: number | null; engagement_strength: number; explicit_intent: unknown; rank_score: number; evidence: unknown[]; profile_tracker_ids?: string[]; profile_contributions?: Record<string, Contribution> }
interface Audience { list_id: string; name: string; updated_at: string; results: Contribution[] }
function contribution(view: ProfileEngagerView): Contribution {
  return { person_id: view.person_id, kind: 'profile_engager', name: view.attributes.name ?? 'Unknown engager', profile_url: view.attributes.profile_url, title: view.attributes.title, company: view.attributes.company, fit_score: view.fit_score, engagement_strength: view.engagement_strength, explicit_intent: view.explicit_intent, rank_score: view.rank_score, evidence: view.evidence.filter(item => item.qualified).slice(0, 20).map(item => ({ ...item, text: item.kind === 'comment' ? item.comment_text : item.post_text, source_url: item.comment_url ?? item.post_url, published_at: item.occurred_at, observed_at: item.last_observed_at })) }
}
function flatten(values: Record<string, Contribution>): Contribution {
  const parts = Object.values(values).sort((a, b) => b.rank_score - a.rank_score)
  const evidence = parts.flatMap(part => part.evidence).filter((item: any, index, items: any[]) => items.findIndex(other => other.engagement_key === item.engagement_key) === index).slice(0, 20)
  return { ...parts[0], evidence, profile_tracker_ids: Object.keys(values), profile_contributions: values }
}
export function detachProfileAudience(trackerId: string, audienceId: string) {
  const audience = getDocument<Audience>('list', audienceId)
  if (!audience) return
  let changed = false
  audience.results = audience.results.flatMap(row => {
    if (!row.profile_contributions?.[trackerId]) return [row]
    changed = true
    const remaining = { ...row.profile_contributions }; delete remaining[trackerId]
    return Object.keys(remaining).length ? [flatten(remaining)] : []
  })
  if (changed) putDocument('list', audienceId, { ...audience, updated_at: new Date().toISOString() })
}
export function queueProfilePeople(trackerId: string, revision: number) {
  profileDb().prepare("INSERT INTO profile_outbox(tracker_id,person_id,revision,state) SELECT ?,person_id,?,'pending' FROM profile_claims WHERE tracker_id=? GROUP BY person_id ON CONFLICT(tracker_id,person_id) DO UPDATE SET revision=excluded.revision,state='pending'").run(trackerId, revision, trackerId)
}
export function drainProfileAudience(trackerId: string) {
  return profileDb().transaction(() => {
    const tracker = requireTracker(trackerId), config = trackerSpec(tracker)
    if (tracker.status !== 'active') return { audience_updates: 0, pending_capacity: 0 }
    const pending = profileDb().prepare("SELECT person_id,revision FROM profile_outbox WHERE tracker_id=? AND state='pending' LIMIT 1000").all(trackerId) as { person_id: string; revision: number }[]
    if (!pending.length) return { audience_updates: 0, pending_capacity: 0 }
    const audience = getDocument<Audience>('list', config.audience_id) ?? { list_id: config.audience_id, name: config.name, updated_at: '', results: [] }
    let updates = 0, capacity = 0
    for (const person of pending) {
      if (person.revision !== tracker.revision) { profileDb().prepare("UPDATE profile_outbox SET state='cancelled' WHERE tracker_id=? AND person_id=?").run(trackerId, person.person_id); continue }
      const view = scoreProfilePerson(trackerId, config, person.person_id)
      const index = audience.results.findIndex(row => row.person_id === person.person_id || Boolean(row.profile_url && view.attributes.profile_url && canonicalUrl(row.profile_url) === canonicalUrl(view.attributes.profile_url)))
      const existing = index < 0 ? undefined : audience.results[index]
      // Preserve independently/manual saved entries and monitor-owned rows.
      if (existing && !existing.profile_contributions) { profileDb().prepare("UPDATE profile_outbox SET state='preserved_external' WHERE tracker_id=? AND person_id=?").run(trackerId, person.person_id); continue }
      if (view.decision === 'qualified' && index < 0 && audience.results.length >= 500) { capacity++; continue }
      const claims = { ...(existing?.profile_contributions ?? {}) }
      if (view.decision === 'qualified') claims[trackerId] = contribution(view); else delete claims[trackerId]
      const next = Object.keys(claims).length ? flatten(claims) : undefined
      if (JSON.stringify(next) !== JSON.stringify(existing)) {
        if (index >= 0) { if (next) audience.results[index] = next; else audience.results.splice(index, 1) }
        else if (next) audience.results.push(next)
        updates++
      }
      profileDb().prepare("UPDATE profile_outbox SET state='delivered' WHERE tracker_id=? AND person_id=?").run(trackerId, person.person_id)
    }
    if (updates) putDocument('list', config.audience_id, { ...audience, updated_at: new Date().toISOString() })
    return { audience_updates: updates, pending_capacity: capacity }
  })()
}
