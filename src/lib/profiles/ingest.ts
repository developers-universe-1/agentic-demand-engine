import { hash, canonicalUrl } from '../monitor/evaluate'
import { profileDb, type PersonBody, type PostRow, type ClaimRow } from './storage'
import type { Engager, ProfileBatch, TrackerConfig, Engagement } from './schemas'

export function resolvePerson(namespace: string, incoming: Engager, observed: number) {
  const db = profileDb(), url = incoming.profile_url ? canonicalUrl(incoming.profile_url) : undefined
  const alias = db.prepare('SELECT person_id,profile_url FROM profile_person_aliases WHERE namespace=? AND external_id=?').get(namespace, incoming.engager_id) as { person_id: string; profile_url?: string } | undefined
  const byUrl = url ? db.prepare('SELECT person_id FROM profile_url_identities WHERE profile_url=?').get(url) as { person_id: string } | undefined : undefined
  if ((alias?.profile_url && url && alias.profile_url !== url) || (alias && byUrl && alias.person_id !== byUrl.person_id)) throw new Error('Identity conflict: stable source ID and profile URL disagree; no identities were merged')
  const id = alias?.person_id ?? byUrl?.person_id ?? `monp-${hash(url ?? `${namespace}:${incoming.engager_id}`)}`
  db.prepare('INSERT INTO profile_person_aliases(namespace,external_id,person_id,profile_url) VALUES(?,?,?,?) ON CONFLICT(namespace,external_id) DO UPDATE SET profile_url=coalesce(profile_person_aliases.profile_url,excluded.profile_url)').run(namespace, incoming.engager_id, id, url ?? null)
  if (url) db.prepare('INSERT OR IGNORE INTO profile_url_identities(profile_url,person_id) VALUES(?,?)').run(url, id)
  const previous = db.prepare('SELECT body FROM profile_people WHERE person_id=?').get(id) as { body: string } | undefined
  const person: PersonBody = previous ? JSON.parse(previous.body) : { attributes: {}, attribute_times: {} }
  for (const [key, value] of Object.entries(incoming)) {
    if (value !== undefined && observed >= (person.attribute_times[key] ?? 0)) {
      ;(person.attributes as Record<string, unknown>)[key] = value
      person.attribute_times[key] = observed
    }
  }
  db.prepare('INSERT INTO profile_people(person_id,body) VALUES(?,?) ON CONFLICT(person_id) DO UPDATE SET body=excluded.body').run(id, JSON.stringify(person))
  return id
}
function eventKey(tracker: string, postKey: string, personId: string, namespace: string, engagement: Engagement) {
  const aliases = engagement.kind === 'reaction' ? [`reaction:${postKey}:${personId}`] : [engagement.comment_url ? `comment-url:${canonicalUrl(engagement.comment_url)}` : undefined, engagement.engagement_id ? `comment-id:${postKey}:${namespace}:${engagement.engagement_id}` : undefined].filter((value): value is string => Boolean(value))
  const known = aliases.flatMap(alias => {
    const row = profileDb().prepare('SELECT event_key FROM profile_event_aliases WHERE tracker_id=? AND alias=?').get(tracker, alias) as { event_key: string } | undefined
    return row ? [row.event_key] : []
  })
  if (new Set(known).size > 1) throw new Error('Comment identity aliases disagree; no events were merged')
  const key = known[0] ?? hash(`${postKey}:${aliases[0]}`)
  for (const alias of aliases) profileDb().prepare('INSERT OR IGNORE INTO profile_event_aliases(tracker_id,alias,event_key) VALUES(?,?,?)').run(tracker, alias, key)
  const existing = profileDb().prepare('SELECT person_id,post_key,kind FROM profile_claims WHERE tracker_id=? AND event_key=? LIMIT 1').get(tracker, key) as Pick<ClaimRow, 'person_id' | 'post_key' | 'kind'> | undefined
  if (existing && (existing.person_id !== personId || existing.post_key !== postKey || existing.kind !== engagement.kind)) throw new Error('Engagement identity conflict; author or post changed')
  return key
}
export function ingestBatch(trackerId: string, config: TrackerConfig, sourceId: string, namespace: string, batch: ProfileBatch, window: { since: number; until: number; maxPosts: number }) {
  const observed = Date.parse(batch.observed_at), db = profileDb()
  if (observed > Date.now()) throw new Error('Observation timestamp cannot be in the future')
  const targets = new Set(config.profile_urls.map(canonicalUrl)), changed = new Set<string>()
  let posts = 0, updates = 0, ignored = 0, retractions = 0
  const sorted = [...batch.posts].sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at) || a.post_id.localeCompare(b.post_id))
  const postKeys = new Set<string>()
  for (const post of sorted) {
    const published = Date.parse(post.published_at)
    if (!targets.has(canonicalUrl(post.author_profile_url)) || published < window.since || published > window.until || published > observed) { ignored++; continue }
    if (posts >= window.maxPosts) { ignored++; continue }
    posts++
    const postKey = hash(canonicalUrl(post.post_url))
    if (postKeys.has(postKey)) throw new Error('Duplicate post URL in one batch')
    postKeys.add(postKey)
    const completeBefore = db.prepare('SELECT observed_at FROM profile_complete_snapshots WHERE tracker_id=? AND post_key=? AND source_id=?').get(trackerId, postKey, sourceId) as { observed_at: number } | undefined
    const stored = db.prepare('SELECT * FROM profile_posts WHERE tracker_id=? AND post_key=?').get(trackerId, postKey) as PostRow | undefined
    if (stored && canonicalUrl(JSON.parse(stored.body).author_profile_url) !== canonicalUrl(post.author_profile_url)) throw new Error('Post URL has conflicting author identities')
    const metadata = { ...post, engagements: [], engagements_complete: false }
    const core = (value: typeof metadata) => JSON.stringify({ author: canonicalUrl(value.author_profile_url), url: canonicalUrl(value.post_url), text: value.text, published_at: value.published_at, deleted: value.deleted })
    if (stored && stored.observed_at === observed && core(JSON.parse(stored.body)) !== core(metadata)) throw new Error('Conflicting post metadata at the same observation time')
    if (stored && observed > stored.observed_at && core(JSON.parse(stored.body)) !== core(metadata)) db.prepare('INSERT INTO profile_change_log(tracker_id,post_key,observed_at,kind,body) VALUES(?,?,?,?,?)').run(trackerId, postKey, observed, 'post_update', JSON.stringify({ previous: JSON.parse(stored.body), current: metadata }))
    if (!stored || observed > stored.observed_at) db.prepare('INSERT INTO profile_posts(tracker_id,post_key,observed_at,body) VALUES(?,?,?,?) ON CONFLICT(tracker_id,post_key) DO UPDATE SET observed_at=excluded.observed_at,body=excluded.body').run(trackerId, postKey, observed, JSON.stringify(metadata))
    const present = new Set<string>(), presentActive = new Set<string>()
    for (const engagement of post.engagements) {
      if (completeBefore && observed < completeBefore.observed_at) continue
      if (engagement.occurred_at && Date.parse(engagement.occurred_at) > observed) throw new Error('Engagement occurrence cannot be after its observation')
      const personId = resolvePerson(namespace, engagement.engager, observed)
      const key = eventKey(trackerId, postKey, personId, namespace, engagement)
      if (present.has(key)) throw new Error('Duplicate engagement in one post snapshot; merge reactions/comments before importing')
      present.add(key)
      if (engagement.state === 'active') presentActive.add(key)
      const previous = db.prepare('SELECT * FROM profile_claims WHERE tracker_id=? AND event_key=? AND source_id=?').get(trackerId, key, sourceId) as ClaimRow | undefined
      if (completeBefore?.observed_at === observed && !previous) throw new Error('Engagement contradicts a complete snapshot at the same observation time')
      const body = JSON.stringify({ engagement, post_url: post.post_url, post_text: post.text }), bodyHash = hash(body)
      if (previous && observed < previous.observed_at) continue
      if (previous && observed === previous.observed_at) {
        if (previous.body_hash !== bodyHash || previous.state !== engagement.state) throw new Error('Conflicting engagement at the same observation time')
        continue
      }
      if (previous && (previous.body_hash !== bodyHash || previous.state !== engagement.state)) db.prepare('INSERT INTO profile_change_log(tracker_id,post_key,event_key,observed_at,kind,body) VALUES(?,?,?,?,?,?)').run(trackerId, postKey, key, observed, 'engagement_update', JSON.stringify({ previous: JSON.parse(previous.body), current: JSON.parse(body) }))
      const first = !previous || (previous.state === 'removed' && engagement.state === 'active') ? observed : previous.first_observed_at
      db.prepare('INSERT INTO profile_claims(tracker_id,event_key,source_id,post_key,person_id,kind,state,observed_at,first_observed_at,body,body_hash) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(tracker_id,event_key,source_id) DO UPDATE SET state=excluded.state,observed_at=excluded.observed_at,first_observed_at=excluded.first_observed_at,body=excluded.body,body_hash=excluded.body_hash').run(trackerId, key, sourceId, postKey, personId, engagement.kind, engagement.state, observed, first, body, bodyHash)
      changed.add(personId); updates++
    }
    if (post.engagements_complete && !post.deleted) {
      const complete = db.prepare('SELECT observed_at FROM profile_complete_snapshots WHERE tracker_id=? AND post_key=? AND source_id=?').get(trackerId, postKey, sourceId) as { observed_at: number } | undefined
      if (complete?.observed_at === observed) {
        const active = db.prepare("SELECT event_key FROM profile_claims WHERE tracker_id=? AND post_key=? AND source_id=? AND state='active' AND observed_at<=?").all(trackerId, postKey, sourceId, observed) as { event_key: string }[]
        if (active.length !== presentActive.size || active.some(item => !presentActive.has(item.event_key))) throw new Error('Conflicting complete snapshot at the same observation time')
      }
      if (!complete || observed > complete.observed_at) {
        const previous = db.prepare("SELECT * FROM profile_claims WHERE tracker_id=? AND post_key=? AND source_id=? AND state='active' AND observed_at<=?").all(trackerId, postKey, sourceId, observed) as ClaimRow[]
        for (const missing of previous) if (!present.has(missing.event_key)) {
          const removedBody = JSON.parse(missing.body); removedBody.engagement.state = 'removed'
          const removedJson = JSON.stringify(removedBody)
          db.prepare('INSERT INTO profile_change_log(tracker_id,post_key,event_key,observed_at,kind,body) VALUES(?,?,?,?,?,?)').run(trackerId, postKey, missing.event_key, observed, 'snapshot_retraction', JSON.stringify({ previous: JSON.parse(missing.body), current: removedBody }))
          db.prepare("UPDATE profile_claims SET state='removed',observed_at=?,body=?,body_hash=? WHERE tracker_id=? AND event_key=? AND source_id=?").run(observed, removedJson, hash(removedJson), trackerId, missing.event_key, sourceId)
          changed.add(missing.person_id); retractions++
        }
        db.prepare('INSERT INTO profile_complete_snapshots(tracker_id,post_key,source_id,observed_at) VALUES(?,?,?,?) ON CONFLICT(tracker_id,post_key,source_id) DO UPDATE SET observed_at=excluded.observed_at').run(trackerId, postKey, sourceId, observed)
      }
    }
    // Post edits/deletions affect all engagers, including people omitted from this partial snapshot.
    const affected = db.prepare('SELECT DISTINCT person_id FROM profile_claims WHERE tracker_id=? AND post_key=?').all(trackerId, postKey) as { person_id: string }[]
    for (const person of affected) changed.add(person.person_id)
  }
  return { posts, updates, retractions, ignored_posts: ignored, people: [...changed], observed }
}
