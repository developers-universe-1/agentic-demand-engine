import { randomUUID } from 'node:crypto'
import { claimJobLease } from '../scheduler/leases'
import { scoreBuyerFit } from '../intent/engine'
import { canonicalUrl } from '../monitor/evaluate'
import { profileSchemas, type ProfileTool, type TrackerConfig, type ProfileBatch } from './schemas'
import { profileDb, requireTracker, trackerSpec, type TrackerRow } from './storage'
import { profileSources, collectProfileSource } from './sources'
import { ingestBatch } from './ingest'
import { scoreProfilePerson } from './scoring'
import { detachProfileAudience, drainProfileAudience, queueProfilePeople } from './audience'
export const profileDescriptions: Record<ProfileTool, string> = {
  suggest_profiles: 'Rank supplied candidate profiles by topics and timestamped audience samples. Does not discover profiles or infer follower demographics. Topic-only recommendations are labeled.',
  create_profile_tracker: 'Persist a paused tracker for selected profile URLs and operator-registered normalized engagement feeds. No account connection, scraping or collection starts.',
  update_profile_tracker: 'Replace tracker settings with an expected revision, pause/invalidate in-flight work and detach its owned audience contribution. Other owners/manual rows are preserved.',
  list_profile_trackers: 'List persistent profile trackers and schedules.', get_profile_tracker: 'Read tracker configuration, source health, recent runs and edit/removal audit history.',
  pause_profile_tracker: 'Pause profile collection and audience reconciliation; invalidate in-flight collection.',
  resume_profile_tracker: 'Activate a tracker for an operator-run worker. Only registered normalized JSON sources are supported; no native social collector is implied.',
  sync_profile_tracker_once: 'Import or refresh bounded post/reaction/comment snapshots from supplied data or registered feeds. Revisits recent posts, preserves separate engager evidence and reconciles local audience membership.',
  backfill_profile_tracker: 'Import up to 100 historical posts within a maximum 90-day window. Same sources, fit/exclusion rules and complete-snapshot safeguards apply; no paid collection job runs.',
  get_profile_engagers: 'Read fit, engagement strength, comment-only request evidence, source provenance and removals. Reactions are attention, not purchase intent.',
  draft_engagement_outreach: 'Create an unsent review-required draft from a currently eligible comment or reaction, with correct author attribution and source evidence. Refuses removed, excluded or unqualified evidence.',
}
export const profileMutations = new Set(['create_profile_tracker', 'update_profile_tracker', 'pause_profile_tracker', 'resume_profile_tracker', 'sync_profile_tracker_once', 'backfill_profile_tracker'])
function summary(row: TrackerRow) { return { tracker_id: row.id, revision: row.revision, status: row.status, config: trackerSpec(row), next_due: new Date(row.next_due).toISOString(), lease_until: row.lease_until ? new Date(row.lease_until).toISOString() : null, last_run_at: row.last_run_at ? new Date(row.last_run_at).toISOString() : null, last_error: row.last_error } }
async function validate(config: TrackerConfig) {
  if (config.min_fit_score > 0 && !Object.values(config.criteria).some(values => values.length)) throw new Error('Buyer fit threshold requires explicit buyer criteria')
  if (new Set(config.profile_urls.map(canonicalUrl)).size !== config.profile_urls.length || new Set(config.source_ids).size !== config.source_ids.length) throw new Error('Profiles and source IDs must be unique')
  const sources = await profileSources()
  return config.source_ids.map(id => ({ id, available: sources.some(source => source.id === id), type: sources.find(source => source.id === id)?.type ?? 'unconfigured' }))
}
interface Window { since: number; until: number; maxPosts: number }
export async function syncProfileTracker(id: string, supplied?: ProfileBatch, backfill?: Window, onlyIfDue = false) {
  profileDb()
  const started = Date.now(), token = claimJobLease('profile_trackers', id, started, onlyIfDue)
  if (!token) { const row = requireTracker(id); if (row.status === 'paused') throw new Error('Profile tracker is paused'); return { tracker_id: id, status: 'busy_or_not_due', updates: 0 } }
  const tracker = requireTracker(id), config = trackerSpec(tracker)
  const window = backfill ?? { since: started - config.recent_post_days * 86400000, until: started, maxPosts: 100 }
  const batches: { sourceId: string; namespace: string; data?: ProfileBatch; error?: string; failures: number }[] = []
  const deferred: string[] = []
  try {
    const registry = supplied ? [] : await profileSources()
    for (const sourceId of supplied ? ['supplied'] : config.source_ids) {
      const previous = profileDb().prepare('SELECT failures,next_retry FROM profile_source_state WHERE tracker_id=? AND revision=? AND source_id=?').get(id, tracker.revision, sourceId) as { failures: number; next_retry: number } | undefined
      if (!supplied && previous && previous.next_retry > started) { deferred.push(sourceId); continue }
      try {
        const source = registry.find(item => item.id === sourceId)
        if (!supplied && !source) throw new Error('Profile source is not registered by the operator')
        batches.push({ sourceId, namespace: source?.namespace ?? 'supplied', data: supplied ?? await collectProfileSource(source!), failures: previous?.failures ?? 0 })
      } catch (error) { batches.push({ sourceId, namespace: '', error: error instanceof Error ? error.message : 'Collection failed', failures: previous?.failures ?? 0 }) }
    }
    const result = profileDb().transaction(() => {
      const current = requireTracker(id)
      if (current.lease_token !== token || current.revision !== tracker.revision || current.status !== 'active' || current.lease_until <= Date.now()) return { tracker_id: id, status: 'superseded', updates: 0 }
      let posts = 0, updates = 0, retractions = 0, ignored = 0
      const errors: { source_id: string; error: string }[] = []
      for (const batch of batches) {
        let outcome: ReturnType<typeof ingestBatch> | undefined
        if (!batch.error && batch.data) {
          try { outcome = profileDb().transaction(() => ingestBatch(id, config, batch.sourceId, batch.namespace, batch.data!, window))() }
          catch (error) { batch.error = error instanceof Error ? error.message : 'Import failed' }
        }
        if (batch.error) {
          const count = batch.failures + 1
          profileDb().prepare('INSERT INTO profile_source_state(tracker_id,revision,source_id,failures,next_retry,last_error) VALUES(?,?,?,?,?,?) ON CONFLICT(tracker_id,revision,source_id) DO UPDATE SET failures=excluded.failures,next_retry=excluded.next_retry,last_error=excluded.last_error').run(id, tracker.revision, batch.sourceId, count, started + Math.min(86400000, 60000 * 2 ** Math.min(count, 10)), batch.error)
          errors.push({ source_id: batch.sourceId, error: batch.error })
        } else if (outcome) {
          posts += outcome.posts; updates += outcome.updates; retractions += outcome.retractions; ignored += outcome.ignored_posts
          profileDb().prepare('INSERT INTO profile_source_state(tracker_id,revision,source_id,cursor,failures,next_retry,last_success,last_error) VALUES(?,?,?,?,0,0,?,NULL) ON CONFLICT(tracker_id,revision,source_id) DO UPDATE SET cursor=max(cursor,excluded.cursor),failures=0,next_retry=0,last_success=excluded.last_success,last_error=NULL').run(id, tracker.revision, batch.sourceId, outcome.observed, started)
        }
      }
      // Reconcile recency and stale profile attributes even when a snapshot has not changed.
      queueProfilePeople(id, tracker.revision)
      const unhealthy = profileDb().prepare('SELECT next_retry FROM profile_source_state WHERE tracker_id=? AND revision=? AND failures>0').all(id, tracker.revision) as { next_retry: number }[]
      const nextDue = Math.min(started + config.interval_minutes * 60000, ...unhealthy.filter(state => state.next_retry > started).map(state => state.next_retry))
      const output = { tracker_id: id, status: unhealthy.length ? 'partial' : supplied || config.source_ids.length ? 'complete' : 'no_sources', revision: tracker.revision, mode: backfill ? 'backfill' : 'recent_refresh', posts, updates, retractions, ignored_posts: ignored, source_failures: errors, deferred_sources: deferred, paid_requests: false }
      profileDb().prepare('INSERT INTO profile_runs(id,tracker_id,created_at,body) VALUES(?,?,?,?)').run(randomUUID(), id, started, JSON.stringify(output))
      profileDb().prepare('UPDATE profile_trackers SET next_due=?,last_run_at=?,last_error=?,lease_token=NULL,lease_until=0 WHERE id=? AND lease_token=?').run(nextDue, started, unhealthy.length ? 'Inspect profile source health for failures' : null, id, token)
      return output
    })()
    return { ...result, ...drainProfileAudience(id), sent: false }
  } catch (error) {
    profileDb().prepare('UPDATE profile_trackers SET lease_token=NULL,lease_until=0,next_due=?,last_error=? WHERE id=? AND lease_token=?').run(started + 60000, error instanceof Error ? error.message : 'Tracker failed', id, token)
    throw error
  }
}
export async function tickProfileTrackers() {
  const rows = profileDb().prepare("SELECT id FROM profile_trackers WHERE status='active' ORDER BY next_due LIMIT 100").all() as { id: string }[]
  const result: unknown[] = []
  for (const { id } of rows) {
    try { drainProfileAudience(id); result.push(await syncProfileTracker(id, undefined, undefined, true)) }
    catch (error) { result.push({ tracker_id: id, status: 'error', error: error instanceof Error ? error.message : 'Tracker failed' }) }
  }
  return result
}
export async function executeProfile(name: ProfileTool, input: unknown): Promise<unknown> {
  switch (name) {
    case 'suggest_profiles': {
      const data = profileSchemas.suggest_profiles.parse(input)
      const candidates = data.candidates.map(candidate => {
        const content = `${candidate.description} ${candidate.topics.join(' ')}`.toLowerCase()
        const topicMatches = data.topic_keywords.filter(word => content.includes(word.toLowerCase()))
        const topicScore = Math.round(100 * topicMatches.length / data.topic_keywords.length)
        const unique = [...new Map(candidate.sampled_engagers.map(person => [person.profile_url ? canonicalUrl(person.profile_url) : person.engager_id, person])).values()]
        const fresh = Boolean(candidate.sample_observed_at && Date.parse(candidate.sample_observed_at) <= Date.now() && Date.parse(candidate.sample_observed_at) >= Date.now() - 90 * 86400000)
        const fitScores = unique.map(person => scoreBuyerFit(person, data.criteria).score)
        const audienceFit = fresh && unique.length ? Math.round(100 * fitScores.filter(score => score !== null && score >= data.min_fit_score).length / unique.length) : null
        return { profile_url: candidate.profile_url, name: candidate.name, topic_score: topicScore, topic_matches: topicMatches, audience_fit_score: audienceFit, sample_size: unique.length, unknown_fit_in_sample: fitScores.filter(score => score === null).length, sample_observed_at: candidate.sample_observed_at ?? null, suggestion_basis: audienceFit === null ? 'topic_only' : 'observed_sample_not_population', rank_score: audienceFit === null ? topicScore : Math.round((topicScore + audienceFit) / 2), warnings: audienceFit === null ? ['No recent usable audience sample; follower fit is unknown'] : ['Provided sample may not represent the full audience'] }
      }).sort((a, b) => b.rank_score - a.rank_score || a.profile_url.localeCompare(b.profile_url))
      return { candidates, discovered_profiles: false, method: 'supplied topics and deduplicated audience samples; no follower demographics inferred' }
    }
    case 'create_profile_tracker': {
      const { config } = profileSchemas.create_profile_tracker.parse(input), sources = await validate(config)
      const id = randomUUID()
      profileDb().prepare("INSERT INTO profile_trackers(id,revision,status,config,next_due,lease_until) VALUES(?,1,'paused',?,?,0)").run(id, JSON.stringify(config), Date.now())
      return { ...summary(requireTracker(id)), sources, attention_is_not_purchase_intent: true }
    }
    case 'update_profile_tracker': {
      const data = profileSchemas.update_profile_tracker.parse(input)
      await validate(data.config)
      return profileDb().transaction(() => {
        const row = requireTracker(data.tracker_id)
        if (row.revision !== data.expected_revision) throw new Error('Tracker revision changed; reload before editing')
        detachProfileAudience(row.id, trackerSpec(row).audience_id)
        profileDb().prepare("UPDATE profile_trackers SET revision=revision+1,status='paused',config=?,next_due=?,lease_token=NULL,lease_until=0 WHERE id=?").run(JSON.stringify(data.config), Date.now(), row.id)
        queueProfilePeople(row.id, row.revision + 1)
        return summary(requireTracker(row.id))
      })()
    }
    case 'list_profile_trackers': {
      const { offset, limit } = profileSchemas.list_profile_trackers.parse(input)
      const total = (profileDb().prepare('SELECT count(*) AS n FROM profile_trackers').get() as { n: number }).n
      const rows = profileDb().prepare('SELECT * FROM profile_trackers ORDER BY next_due,id LIMIT ? OFFSET ?').all(limit, offset) as TrackerRow[]
      return { trackers: rows.map(summary), total, next_offset: offset + limit < total ? offset + limit : null }
    }
    case 'get_profile_tracker': {
      const { tracker_id: id } = profileSchemas.get_profile_tracker.parse(input), row = requireTracker(id)
      return { ...summary(row), source_health: profileDb().prepare('SELECT source_id,cursor,failures,next_retry,last_success,last_error FROM profile_source_state WHERE tracker_id=? AND revision=?').all(id, row.revision), pending_audience_updates: (profileDb().prepare("SELECT count(*) AS n FROM profile_outbox WHERE tracker_id=? AND state='pending'").get(id) as { n: number }).n, recent_runs: (profileDb().prepare('SELECT body FROM profile_runs WHERE tracker_id=? ORDER BY created_at DESC LIMIT 10').all(id) as { body: string }[]).map(item => JSON.parse(item.body)), recent_changes: (profileDb().prepare('SELECT * FROM profile_change_log WHERE tracker_id=? ORDER BY id DESC LIMIT 10').all(id) as { body: string }[]).map(({ body, ...change }) => ({ ...change, ...JSON.parse(body) })) }
    }
    case 'pause_profile_tracker': {
      const { tracker_id: id } = profileSchemas.pause_profile_tracker.parse(input); requireTracker(id)
      profileDb().prepare("UPDATE profile_trackers SET status='paused',lease_token=NULL,lease_until=0 WHERE id=?").run(id)
      return summary(requireTracker(id))
    }
    case 'resume_profile_tracker': {
      const { tracker_id: id } = profileSchemas.resume_profile_tracker.parse(input)
      const sources = await validate(trackerSpec(requireTracker(id)))
      if (sources.some(source => !source.available)) throw new Error('Register selected profile sources before resuming')
      profileDb().prepare("UPDATE profile_trackers SET status='active',next_due=? WHERE id=?").run(Date.now(), id)
      return summary(requireTracker(id))
    }
    case 'sync_profile_tracker_once': { const data = profileSchemas.sync_profile_tracker_once.parse(input); return syncProfileTracker(data.tracker_id, data.batch) }
    case 'backfill_profile_tracker': {
      const data = profileSchemas.backfill_profile_tracker.parse(input), until = data.until ? Date.parse(data.until) : Date.now(), since = Date.parse(data.since)
      if (until > Date.now() || since > until || until - since > 90 * 86400000 || since < Date.now() - 90 * 86400000 - 1000) throw new Error('Backfill must be ordered, non-future, and within the last 90 days')
      return syncProfileTracker(data.tracker_id, data.batch, { since, until, maxPosts: data.max_posts })
    }
    case 'get_profile_engagers': {
      const data = profileSchemas.get_profile_engagers.parse(input), row = requireTracker(data.tracker_id), config = trackerSpec(row)
      const ids = profileDb().prepare('SELECT DISTINCT person_id FROM profile_claims WHERE tracker_id=?').all(row.id) as { person_id: string }[]
      const views = ids.map(({ person_id }) => scoreProfilePerson(row.id, config, person_id)).filter(view => (data.include_inactive || view.decision !== 'inactive') && (data.include_unqualified || view.decision === 'qualified')).sort((a, b) => b.rank_score - a.rank_score || a.person_id.localeCompare(b.person_id))
      return { engagers: views.slice(data.offset, data.offset + data.limit), total: views.length, next_offset: data.offset + data.limit < views.length ? data.offset + data.limit : null, scored_at: new Date().toISOString(), attention_is_not_purchase_intent: true }
    }
    case 'draft_engagement_outreach': {
      const data = profileSchemas.draft_engagement_outreach.parse(input), tracker = requireTracker(data.tracker_id)
      const person = scoreProfilePerson(tracker.id, trackerSpec(tracker), data.person_id)
      if (person.decision !== 'qualified') throw new Error('Engager is excluded, unqualified, inactive or needs review; no draft created')
      const evidence = data.engagement_key ? person.evidence.find(item => item.engagement_key === data.engagement_key && item.qualified) : person.evidence.filter(item => item.qualified).sort((a, b) => (b.kind === 'comment' ? 1 : 0) - (a.kind === 'comment' ? 1 : 0))[0]
      if (!evidence) throw new Error('No currently eligible engagement evidence')
      const opener = evidence.kind === 'comment' ? `Your comment “${evidence.comment_text!.slice(0, 500)}” on the post “${evidence.post_text.slice(0, 200)}” caught my attention.` : `I noticed your ${evidence.reaction_type ?? 'reaction'} on the post “${evidence.post_text.slice(0, 200)}”.`
      return { person_id: person.person_id, channel: data.channel, body: `Hi ${person.attributes.name ?? 'there'}, ${opener}\n\n${data.offer}\n\n${data.call_to_action}`, engagement_kind: evidence.kind, evidence, requires_review: true, sent: false, attention_is_not_purchase_intent: true }
    }
  }
}
