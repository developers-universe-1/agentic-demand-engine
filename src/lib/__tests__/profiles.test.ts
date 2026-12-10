import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { executeProfile, syncProfileTracker, tickProfileTrackers } from '../profiles/engine'
import { profileBatch } from '../profiles/schemas'
import { profileDb, requireTracker } from '../profiles/storage'
import { drainProfileAudience, queueProfilePeople } from '../profiles/audience'
import * as sources from '../profiles/sources'
import { closeStore, getDocument, putDocument } from '../intent/store'
import { claimJobLease } from '../scheduler/leases'
let directory: string, now: number
const oldData = process.env.DEMAND_DATA_DIR, oldSources = process.env.DEMAND_PROFILE_SOURCES
const author = 'https://example.org/creators/a'
const config = { name: 'Founder engagement', profile_urls: [author], criteria: { titles: ['Founder'] }, topic_keywords: ['outbound'], audience_id: 'audience' }
const person = (id = 'a') => ({ engager_id: id, name: 'Same Name', title: 'Founder', profile_url: `https://example.org/people/${id}` })
const reaction = (id = 'a') => ({ engager: person(id), kind: 'reaction', reaction_type: 'like' })
const comment = (id = 'a') => ({ engager: person(id), kind: 'comment', engagement_id: `comment-${id}`, comment_url: `https://example.org/comments/${id}`, comment_text: 'I am looking for outbound recommendations' })
const iso = (delta: number) => new Date(now + delta).toISOString()
function batch(events: unknown[], delta = -10000, extras: object = {}) { return profileBatch.parse({ observed_at: iso(delta), posts: [{ post_id: 'post-1', author_profile_url: author, post_url: 'https://example.org/posts/1', text: 'Outbound discussion: we need help', published_at: iso(-86400000), engagements: events, ...extras }] }) }
async function active(extra: object = {}) { const row = await executeProfile('create_profile_tracker', { config: { ...config, ...extra } }) as any; await executeProfile('resume_profile_tracker', { tracker_id: row.tracker_id }); return row.tracker_id as string }
async function views(id: string, extra: object = {}) { return await executeProfile('get_profile_engagers', { tracker_id: id, ...extra }) as any }
const audience = () => getDocument<any>('list', 'audience')?.results ?? []
beforeEach(() => { now = Date.now(); directory = mkdtempSync(join(tmpdir(), 'profile-unit-')); process.env.DEMAND_DATA_DIR = directory; delete process.env.DEMAND_PROFILE_SOURCES })
afterEach(() => { jest.restoreAllMocks(); closeStore(); rmSync(directory, { recursive: true, force: true }); if (oldData === undefined) delete process.env.DEMAND_DATA_DIR; else process.env.DEMAND_DATA_DIR = oldData; if (oldSources === undefined) delete process.env.DEMAND_PROFILE_SOURCES; else process.env.DEMAND_PROFILE_SOURCES = oldSources })
it('keeps reaction attention separate from author intent and drafts with correct attribution', async () => {
  const id = await active(); await syncProfileTracker(id, batch([reaction()]))
  const row = (await views(id)).engagers[0]
  expect(row.fit_score).toBe(100); expect(row.explicit_intent).toBeNull(); expect(row.evidence[0].occurred_at).toBeNull()
  expect(audience()[0].intent_score).toBeUndefined()
  const draft = await executeProfile('draft_engagement_outreach', { tracker_id: id, person_id: row.person_id, channel: 'email', offer: 'Help', call_to_action: 'Interested?' }) as any
  expect(draft.body).toContain('your like on the post'); expect(draft.body).not.toContain('Your comment'); expect(draft.sent).toBe(false)
})
it('revisits posts for late engagers, upserts reaction changes and comments without duplicates', async () => {
  const id = await active(); await syncProfileTracker(id, batch([reaction()]))
  await syncProfileTracker(id, batch([{ ...reaction(), reaction_type: 'celebrate' }, comment(), reaction('b')], -9000))
  expect((await views(id)).total).toBe(2)
  const first = (await views(id)).engagers.find((row: any) => row.attributes.engager_id === 'a')
  expect(first.evidence).toHaveLength(2); expect(first.explicit_intent.quote).toContain('I am looking')
  expect(first.evidence.find((e: any) => e.kind === 'reaction').reaction_type).toBe('celebrate')
  expect(await syncProfileTracker(id, batch([{ ...reaction(), reaction_type: 'celebrate' }, comment(), reaction('b')], -9000))).toMatchObject({ updates: 0 })
  expect(audience()).toHaveLength(2)
})
it('edits comments, audits changes, and never drafts from removed evidence', async () => {
  const id = await active(); await syncProfileTracker(id, batch([comment()]))
  const original = (await views(id)).engagers[0]
  await syncProfileTracker(id, batch([{ ...comment(), comment_text: 'Useful outbound discussion' }], -9000))
  expect((await views(id)).engagers[0].explicit_intent).toBeNull()
  await syncProfileTracker(id, batch([{ ...comment(), state: 'removed' }], -8000))
  expect(audience()).toHaveLength(0)
  await expect(executeProfile('draft_engagement_outreach', { tracker_id: id, person_id: original.person_id, engagement_key: original.evidence[0].engagement_key, channel: 'email', offer: 'Help', call_to_action: 'Interested?' })).rejects.toThrow('no draft')
  expect((await executeProfile('get_profile_tracker', { tracker_id: id }) as any).recent_changes).toHaveLength(2)
})
it('treats omissions as removals only in newer complete snapshots and blocks stale resurrection', async () => {
  const id = await active(); await syncProfileTracker(id, batch([reaction(), comment()], -10000))
  await syncProfileTracker(id, batch([], -9000)); expect((await views(id)).total).toBe(1)
  expect(await syncProfileTracker(id, batch([reaction()], -8000, { engagements_complete: true }))).toMatchObject({ retractions: 1 })
  expect((await views(id)).engagers[0].evidence.filter((e: any) => e.qualified)).toHaveLength(1)
  await syncProfileTracker(id, batch([], -7000, { engagements_complete: true }))
  await syncProfileTracker(id, batch([reaction(), comment('new')], -7500))
  expect((await views(id)).total).toBe(0); expect(audience()).toHaveLength(0)
})
it('preserves qualification from a different active event and retracts on post deletion or context edit', async () => {
  const id = await active(); await syncProfileTracker(id, batch([reaction(), comment()]))
  await syncProfileTracker(id, batch([{ ...comment(), state: 'removed' }], -9000)); expect(audience()).toHaveLength(1)
  await syncProfileTracker(id, batch([], -8000, { text: 'An unrelated topic' })); expect(audience()).toHaveLength(0)
  await syncProfileTracker(id, batch([reaction()], -7000)); expect(audience()).toHaveLength(1)
  await syncProfileTracker(id, batch([], -6000, { deleted: true })); expect(audience()).toHaveLength(0)
})
it('never merges on names; conflicts roll back the source and retain its previous cursor', async () => {
  const id = await active(); await syncProfileTracker(id, batch([reaction(), reaction('b')]))
  expect((await views(id)).total).toBe(2)
  const before = (await executeProfile('get_profile_tracker', { tracker_id: id }) as any).source_health[0].cursor
  const bad = batch([{ ...reaction(), engager: { ...person(), profile_url: 'https://example.org/people/b' } }], -9000)
  expect(await syncProfileTracker(id, bad)).toMatchObject({ status: 'partial' })
  expect((await executeProfile('get_profile_tracker', { tracker_id: id }) as any).source_health[0]).toMatchObject({ cursor: before, failures: 1 })
  expect((await views(id)).total).toBe(2)
})
it('retains other tracker ownership and independent manual rows', async () => {
  const one = await active(), two = await active(); await syncProfileTracker(one, batch([reaction()])); await syncProfileTracker(two, batch([reaction()]))
  expect(audience()[0].profile_tracker_ids).toHaveLength(2)
  await executeProfile('update_profile_tracker', { tracker_id: one, expected_revision: 1, config: { ...config, exclude_person_ids: ['a'] } })
  expect(audience()[0].profile_tracker_ids).toEqual([two])
  await syncProfileTracker(two, batch([], -9000, { engagements_complete: true })); expect(audience()).toHaveLength(0)
  putDocument('list', 'audience', { list_id: 'audience', name: 'Manual', updated_at: iso(0), results: [{ person_id: 'manual', profile_url: person().profile_url, name: 'Manual entry' }] })
  await syncProfileTracker(two, batch([reaction()], -8000)); expect(audience()).toEqual([{ person_id: 'manual', profile_url: person().profile_url, name: 'Manual entry' }])
})
it('rejects stale settings revisions, applies exclusions, and replays pending audience work', async () => {
  const id = await active(); await syncProfileTracker(id, batch([reaction()]))
  const update = { tracker_id: id, expected_revision: 1, config: { ...config, exclude_profiles: [person().profile_url] } }
  await executeProfile('update_profile_tracker', update)
  await expect(executeProfile('update_profile_tracker', update)).rejects.toThrow('revision')
  await executeProfile('resume_profile_tracker', { tracker_id: id }); queueProfilePeople(id, 2); drainProfileAudience(id)
  expect(audience()).toHaveLength(0); expect((await views(id, { include_unqualified: true })).engagers[0].decision).toBe('excluded')
})
it('fences collection if paused or its lease replaced while a feed is loading', async () => {
  const registry = join(directory, 'sources.json'); process.env.DEMAND_PROFILE_SOURCES = registry
  writeFileSync(registry, JSON.stringify([{ id: 'feed', namespace: 'provider', type: 'file', label: 'Fixture', path: 'feed.json' }]))
  const id = await active({ source_ids: ['feed'] })
  const mock = jest.spyOn(sources, 'collectProfileSource').mockImplementation(async () => { await executeProfile('pause_profile_tracker', { tracker_id: id }); return batch([reaction()]) })
  expect(await syncProfileTracker(id)).toMatchObject({ status: 'superseded' }); expect((await views(id)).total).toBe(0)
  await executeProfile('resume_profile_tracker', { tracker_id: id })
  mock.mockImplementation(async () => { profileDb().prepare('UPDATE profile_trackers SET lease_until=0 WHERE id=?').run(id); expect(claimJobLease('profile_trackers', id)).toBeTruthy(); return batch([reaction()]) })
  expect(await syncProfileTracker(id)).toMatchObject({ status: 'superseded' }); expect(requireTracker(id).lease_token).toBeTruthy()
})
it('polls registered files, deduplicates ticks, backs off failures and bounds historical imports', async () => {
  const registry = join(directory, 'sources.json'), file = join(directory, 'feed.json'); process.env.DEMAND_PROFILE_SOURCES = registry
  writeFileSync(registry, JSON.stringify([{ id: 'feed', namespace: 'provider', type: 'file', label: 'Fixture', path: 'feed.json' }]))
  writeFileSync(file, JSON.stringify(batch([reaction()])))
  const id = await active({ source_ids: ['feed'] }); expect((await tickProfileTrackers()).length).toBe(1); expect((await views(id)).total).toBe(1)
  expect((await tickProfileTrackers())[0]).toMatchObject({ status: 'busy_or_not_due' })
  writeFileSync(file, 'invalid JSON'); expect(await syncProfileTracker(id)).toMatchObject({ status: 'partial' })
  expect(await syncProfileTracker(id)).toMatchObject({ deferred_sources: ['feed'] })
  await expect(executeProfile('backfill_profile_tracker', { tracker_id: id, since: iso(-91 * 86400000), batch: batch([]) })).rejects.toThrow('90 days')
  expect(await executeProfile('backfill_profile_tracker', { tracker_id: id, since: iso(-7 * 86400000), batch: batch([comment()], -8000) })).toMatchObject({ mode: 'backfill' })
})
it('labels topic-only suggestions and never invents full follower demographics', async () => {
  const result = await executeProfile('suggest_profiles', { request: 'Find outbound creators', criteria: { titles: ['Founder'] }, topic_keywords: ['outbound'], candidates: [{ profile_url: author, topics: ['outbound'] }, { profile_url: 'https://example.org/creators/b', topics: ['outbound'], sample_observed_at: iso(-1000), sampled_engagers: [person(), person(), { ...person('b'), title: 'Student' }] }] }) as any
  expect(result.discovered_profiles).toBe(false)
  expect(result.candidates.find((c: any) => c.profile_url === author)).toMatchObject({ suggestion_basis: 'topic_only', audience_fit_score: null })
  expect(result.candidates.find((c: any) => c.profile_url !== author)).toMatchObject({ sample_size: 2, audience_fit_score: 50, suggestion_basis: 'observed_sample_not_population' })
})
it('holds dissenting comments for review and refuses unknown buyer fit or malformed comments', async () => {
  const id = await active(); await syncProfileTracker(id, batch([reaction(), { ...comment(), comment_text: 'I disagree with this outbound advice' }]))
  expect((await views(id)).total).toBe(0); expect((await views(id, { include_unqualified: true })).engagers[0].decision).toBe('review')
  expect(() => batch([{ engager: person(), kind: 'comment', comment_text: 'hello' }])).toThrow('stable')
})
it('limits backfill to selected posts and keeps unknown/stale buyer attributes unqualified', async () => {
  const id = await active({ recent_post_days: 7 })
  const old = batch([reaction()], -10000); old.posts[0].published_at = iso(-20 * 86400000)
  expect(await syncProfileTracker(id, old)).toMatchObject({ ignored_posts: 1 }); expect((await views(id)).total).toBe(0)
  expect(await executeProfile('backfill_profile_tracker', { tracker_id: id, since: iso(-30 * 86400000), batch: old })).toMatchObject({ updates: 1 })
  expect((await views(id)).total).toBe(1)
  // Old snapshots never refresh known title observations to the present.
  profileDb().prepare("UPDATE profile_people SET body=json_set(body,'$.attribute_times.title',?)").run(now - 91 * 86400000)
  expect((await views(id)).total).toBe(0)
})
it('uses source-scoped removals, shares URL identities across namespaces and ignores deselected sources', async () => {
  const registry = join(directory, 'sources.json'); process.env.DEMAND_PROFILE_SOURCES = registry
  writeFileSync(registry, JSON.stringify(['one', 'two'].map(id => ({ id, namespace: id, type: 'file', label: id, path: `${id}.json` }))))
  writeFileSync(join(directory, 'one.json'), JSON.stringify(batch([comment()])))
  writeFileSync(join(directory, 'two.json'), JSON.stringify(batch([{ ...comment(), engager: { ...person(), engager_id: 'different-provider-id' } }], -9000)))
  const id = await active({ source_ids: ['one', 'two'] }); await syncProfileTracker(id)
  expect((await views(id)).total).toBe(1); expect((await views(id)).engagers[0].evidence).toHaveLength(1)
  writeFileSync(join(directory, 'one.json'), JSON.stringify(batch([], -9500, { engagements_complete: true })))
  await syncProfileTracker(id); expect((await views(id)).total).toBe(1)
  await executeProfile('update_profile_tracker', { tracker_id: id, expected_revision: 1, config: { ...config, source_ids: ['one'] } })
  await executeProfile('resume_profile_tracker', { tracker_id: id }); await syncProfileTracker(id)
  expect((await views(id)).total).toBe(0); expect(audience()).toHaveLength(0)
})
it('holds equally fresh conflicting source claims for review', async () => {
  const registry = join(directory, 'sources.json'); process.env.DEMAND_PROFILE_SOURCES = registry
  writeFileSync(registry, JSON.stringify(['one', 'two'].map(id => ({ id, namespace: id, type: 'file', label: id, path: `${id}.json` }))))
  writeFileSync(join(directory, 'one.json'), JSON.stringify(batch([comment()])))
  writeFileSync(join(directory, 'two.json'), JSON.stringify(batch([{ ...comment(), state: 'removed' }])))
  const id = await active({ source_ids: ['one', 'two'] }); await syncProfileTracker(id)
  expect((await views(id, { include_unqualified: true, include_inactive: true })).engagers[0].decision).toBe('review')
  expect(audience()).toHaveLength(0)
})
it('retains pending audience work when full, then recovers after capacity is available', async () => {
  const id = await active()
  putDocument('list', 'audience', { list_id: 'audience', name: 'Full', updated_at: iso(0), results: Array.from({ length: 500 }, (_, i) => ({ person_id: `manual-${i}`, name: 'Manual' })) })
  expect(await syncProfileTracker(id, batch([reaction()]))).toMatchObject({ pending_capacity: 1 })
  const doc = getDocument<any>('list', 'audience'); doc.results.pop(); putDocument('list', 'audience', doc)
  expect(drainProfileAudience(id)).toMatchObject({ audience_updates: 1 }); expect(audience()).toHaveLength(500)
  expect(audience().filter((r: any) => r.kind === 'profile_engager')).toHaveLength(1)
})
it('does not advance evidence freshness for repeated snapshots or accept unregistered feed URLs', async () => {
  const id = await active(); const data = batch([reaction()]); await syncProfileTracker(id, data)
  const first = (await views(id)).engagers[0].evidence[0].first_observed_at
  await syncProfileTracker(id, batch([reaction()], -9000)); expect((await views(id)).engagers[0].evidence[0].first_observed_at).toBe(first)
  await expect(executeProfile('sync_profile_tracker_once', { tracker_id: id, url: 'https://example.org/feed' })).rejects.toThrow()
  expect(await executeProfile('create_profile_tracker', { config: { ...config, source_ids: ['unregistered'] } })).toMatchObject({ status: 'paused', sources: [{ available: false }] })
})

it('rejects contradictory complete snapshots with the same observation version', async () => {
  const id = await active(); await syncProfileTracker(id, batch([reaction()], -10000, { engagements_complete: true }))
  expect(await syncProfileTracker(id, batch([reaction(), comment('new')], -10000))).toMatchObject({ status: 'partial' })
  expect(await syncProfileTracker(id, batch([], -10000, { engagements_complete: true }))).toMatchObject({ status: 'partial' })
  expect((await views(id)).total).toBe(1)
})
it.each(['We are not looking for outbound recommendations', 'I am no longer looking for outbound recommendations', 'We don’t need help with outbound'])('never treats a negated request as positive evidence: %s', async wording => {
  const id = await active()
  await syncProfileTracker(id, batch([{ ...comment(), comment_text: wording }]))
  expect((await views(id)).total).toBe(0)
  const person = (await views(id, { include_unqualified: true })).engagers[0]
  expect(person.explicit_intent).toBeNull()
  await expect(executeProfile('draft_engagement_outreach', { tracker_id: id, person_id: person.person_id, channel: 'email', offer: 'Help', call_to_action: 'Interested?' })).rejects.toThrow('no draft')
})
it('does not invent source conflicts from different provider IDs or equivalent profile metadata', async () => {
  const registry = join(directory, 'sources.json'); process.env.DEMAND_PROFILE_SOURCES = registry
  writeFileSync(registry, JSON.stringify(['one', 'two'].map(id => ({ id, namespace: id, type: 'file', label: id, path: `${id}.json` }))))
  writeFileSync(join(directory, 'one.json'), JSON.stringify(batch([comment()])))
  writeFileSync(join(directory, 'two.json'), JSON.stringify(batch([{ ...comment(), engagement_id: 'provider-comment-99', engager: { ...person(), engager_id: 'provider-person-99', company: 'Example Company' } }])))
  const id = await active({ source_ids: ['one', 'two'] }); await syncProfileTracker(id)
  expect((await views(id)).total).toBe(1)
  expect((await views(id)).engagers[0].evidence).toHaveLength(1)
  expect((await views(id)).engagers[0].evidence[0].source_ids).toEqual(['one', 'two'])
})
it('does not renew unknown engagement occurrence when another source refreshes the same reaction', async () => {
  const registry = join(directory, 'sources.json'); process.env.DEMAND_PROFILE_SOURCES = registry
  writeFileSync(registry, JSON.stringify(['one', 'two'].map(id => ({ id, namespace: id, type: 'file', label: id, path: `${id}.json` }))))
  const old = batch([reaction()], -40 * 86400000); old.posts[0].published_at = iso(-50 * 86400000)
  writeFileSync(join(directory, 'one.json'), JSON.stringify(old))
  writeFileSync(join(directory, 'two.json'), JSON.stringify({ ...old, posts: old.posts.map(post => ({ ...post, engagements: [] })) }))
  const id = await active({ source_ids: ['one', 'two'], recent_post_days: 90 }); await syncProfileTracker(id)
  const fresh = batch([{ ...reaction(), engager: { ...person(), engager_id: 'provider-person-99' } }], -9000); fresh.posts[0].published_at = old.posts[0].published_at
  writeFileSync(join(directory, 'two.json'), JSON.stringify(fresh)); await syncProfileTracker(id)
  expect((await views(id)).total).toBe(0)
  const row = (await views(id, { include_unqualified: true })).engagers[0]
  expect(row.evidence[0].first_observed_at).toBe(old.observed_at)
  expect(row.evidence[0].occurred_at).toBeNull()
})

it('still holds actual comment-content disagreements between equally fresh sources for review', async () => {
  const registry = join(directory, 'sources.json'); process.env.DEMAND_PROFILE_SOURCES = registry
  writeFileSync(registry, JSON.stringify(['one', 'two'].map(id => ({ id, namespace: id, type: 'file', label: id, path: `${id}.json` }))))
  writeFileSync(join(directory, 'one.json'), JSON.stringify(batch([comment()])))
  writeFileSync(join(directory, 'two.json'), JSON.stringify(batch([{ ...comment(), comment_text: 'Outbound systems are already working well' }])))
  const id = await active({ source_ids: ['one', 'two'] }); await syncProfileTracker(id)
  expect((await views(id)).total).toBe(0)
  expect((await views(id, { include_unqualified: true, include_inactive: true })).engagers[0].decision).toBe('review')
  expect(audience()).toHaveLength(0)
})
