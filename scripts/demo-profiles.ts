import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { executeProfile, tickProfileTrackers } from '../src/lib/profiles/engine'
import { closeStore } from '../src/lib/intent/store'
const temporary = mkdtempSync(join(tmpdir(), 'profile-demo-'))
process.env.DEMAND_DATA_DIR = temporary
process.env.DEMAND_PROFILE_SOURCES = join(temporary, 'sources.json')
const now = Date.now(), iso = (offset: number) => new Date(now + offset).toISOString()
const author = 'https://example.org/creators/outbound'
const person = { engager_id: 'example-founder', name: 'Fictitious Founder', title: 'Founder', profile_url: 'https://example.org/people/founder' }
const post = { post_id: 'post-1', author_profile_url: author, post_url: 'https://example.org/posts/1', text: 'Outbound systems discussion', published_at: iso(-86400000), engagements_complete: true }
async function main() {
  const file = join(temporary, 'feed.json')
  writeFileSync(process.env.DEMAND_PROFILE_SOURCES!, JSON.stringify([{ id: 'demo-profile-feed', namespace: 'synthetic', type: 'file', label: 'Synthetic engagements', path: file }]))
  const config = { name: 'Synthetic profile engagement tracker', profile_urls: [author], criteria: { titles: ['Founder'] }, topic_keywords: ['outbound'], source_ids: ['demo-profile-feed'], audience_id: 'profile-demo' }
  const created = await executeProfile('create_profile_tracker', { config }) as any
  const args = { tracker_id: created.tracker_id }
  await executeProfile('resume_profile_tracker', args)
  const reaction = { engager: person, kind: 'reaction', reaction_type: 'like' }
  writeFileSync(file, JSON.stringify({ observed_at: iso(-10000), posts: [{ ...post, engagements: [reaction] }] }))
  const first = await tickProfileTrackers()
  const initial = await executeProfile('get_profile_engagers', args) as any
  assert.equal(initial.engagers.length, 1)
  assert.equal(initial.engagers[0].explicit_intent, null)
  writeFileSync(file, JSON.stringify({ observed_at: iso(-9000), posts: [{ ...post, engagements: [{ ...reaction, reaction_type: 'celebrate' }, { engager: person, kind: 'comment', engagement_id: 'comment-1', comment_text: 'I am looking for outbound recommendations' }] }] }))
  const refresh = await executeProfile('sync_profile_tracker_once', args)
  const repeat = await executeProfile('sync_profile_tracker_once', args) as any
  assert.equal(repeat.updates, 0)
  const engagers = await executeProfile('get_profile_engagers', args) as any
  assert.equal(engagers.engagers[0].evidence.length, 2)
  const draft = await executeProfile('draft_engagement_outreach', { ...args, person_id: engagers.engagers[0].person_id, channel: 'email', offer: 'A free outbound workflow checklist.', call_to_action: 'Would that help?' }) as any
  assert.equal(draft.sent, false)
  assert.match(draft.body, /Your comment/)
  const backfill = await executeProfile('backfill_profile_tracker', { ...args, since: iso(-7 * 86400000), max_posts: 20 })
  writeFileSync(file, JSON.stringify({ observed_at: iso(-8000), posts: [{ ...post, engagements: [] }] }))
  const removed = await executeProfile('sync_profile_tracker_once', args) as any
  assert.equal(removed.retractions, 2)
  assert.equal((await executeProfile('get_profile_engagers', args) as any).total, 0)
  await executeProfile('pause_profile_tracker', args)
  console.log(JSON.stringify({ synthetic: true, first_worker_tick: first, refresh, duplicate_check: repeat, engagers, draft, backfill, removed, status: 'paused', external_requests: 0, storage: 'temporary; removed after demo' }, null, 2))
}
main().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => { closeStore(); rmSync(temporary, { recursive: true, force: true }) })
