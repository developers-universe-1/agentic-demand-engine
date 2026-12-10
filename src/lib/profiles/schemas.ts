import { z } from 'zod'
import { criteriaSchema, identifier } from '../intent/schemas'
export const profileUrl = z.url().refine(value => ['https:', 'http:'].includes(new URL(value).protocol), 'Expected HTTP(S) URL')
const externalId = z.string().trim().min(1).max(200)
const term = z.string().trim().min(1).max(100)
export const engagerSchema = z.object({
  engager_id: externalId, name: z.string().min(1).max(300).optional(), profile_url: profileUrl.optional(),
  title: z.string().max(300).optional(), company: z.string().max(300).optional(),
  industry: z.string().max(300).optional(), companySize: z.string().max(100).optional(),
  company_domain: z.string().trim().min(3).max(253).regex(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,63}$/i).optional(),
}).strict()
export const engagementSchema = z.object({
  engager: engagerSchema, kind: z.enum(['reaction', 'comment']), engagement_id: externalId.optional(),
  reaction_type: z.string().min(1).max(50).optional(), comment_text: z.string().max(4000).optional(), comment_url: profileUrl.optional(),
  occurred_at: z.iso.datetime({ offset: true }).optional(), state: z.enum(['active', 'removed']).default('active'),
}).strict().refine(item => item.kind !== 'comment' || Boolean(item.engagement_id || item.comment_url), 'A comment needs a stable engagement_id or comment_url')
  .refine(item => item.kind !== 'comment' || item.state === 'removed' || Boolean(item.comment_text?.trim()), 'An active comment needs its own text')
  .refine(item => item.kind !== 'reaction' || (!item.comment_text && !item.comment_url), 'Reaction records cannot carry comment text')
export const profilePost = z.object({
  post_id: externalId, author_profile_url: profileUrl, post_url: profileUrl, text: z.string().max(6000),
  published_at: z.iso.datetime({ offset: true }), deleted: z.boolean().default(false),
  engagements_complete: z.boolean().default(false), engagements: z.array(engagementSchema).max(200).default([]),
}).strict()
export const profileBatch = z.object({ observed_at: z.iso.datetime({ offset: true }), posts: z.array(profilePost).max(100) }).strict()
  .refine(batch => batch.posts.reduce((n, post) => n + post.engagements.length, 0) <= 1000, 'A batch supports up to 1000 engagements')
export const trackerConfig = z.object({
  name: z.string().trim().min(1).max(200), profile_urls: z.array(profileUrl).min(1).max(20), criteria: criteriaSchema,
  topic_keywords: z.array(term).max(30).default([]), source_ids: z.array(identifier).max(5).default([]), audience_id: identifier,
  min_fit_score: z.number().int().min(0).max(100).default(60), min_engagement_score: z.number().int().min(0).max(100).default(20),
  exclude_person_ids: z.array(externalId).max(200).default([]), exclude_profiles: z.array(profileUrl).max(200).default([]),
  exclude_companies: z.array(term).max(100).default([]), exclude_company_domains: z.array(z.string().min(3).max(253).regex(/^(?:[a-z0-9-]+\.)+[a-z0-9-]{2,63}$/i)).max(100).default([]),
  interval_minutes: z.number().int().min(15).max(1440).default(60), recent_post_days: z.number().int().min(1).max(90).default(14),
  engagement_window_days: z.number().int().min(1).max(90).default(30), max_profile_age_days: z.number().int().min(1).max(365).default(90),
}).strict()
const idInput = z.object({ tracker_id: identifier }).strict()
const paging = { offset: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(100).default(25) }
export const profileSchemas = {
  suggest_profiles: z.object({ request: z.string().min(3).max(2000), criteria: criteriaSchema, topic_keywords: z.array(term).min(1).max(30), min_fit_score: z.number().int().min(0).max(100).default(60), candidates: z.array(z.object({ profile_url: profileUrl, name: z.string().max(300).optional(), topics: z.array(term).max(50).default([]), description: z.string().max(2000).default(''), sample_observed_at: z.iso.datetime({ offset: true }).optional(), sampled_engagers: z.array(engagerSchema).max(100).default([]) }).strict().refine(item => !item.sampled_engagers.length || Boolean(item.sample_observed_at), 'Audience samples require their actual observation timestamp')).max(50) }).strict(),
  create_profile_tracker: z.object({ config: trackerConfig }).strict(),
  update_profile_tracker: z.object({ tracker_id: identifier, expected_revision: z.number().int().min(1), config: trackerConfig }).strict(),
  list_profile_trackers: z.object(paging).strict(), get_profile_tracker: idInput,
  pause_profile_tracker: idInput, resume_profile_tracker: idInput,
  sync_profile_tracker_once: z.object({ tracker_id: identifier, batch: profileBatch.optional() }).strict(),
  backfill_profile_tracker: z.object({ tracker_id: identifier, since: z.iso.datetime({ offset: true }), until: z.iso.datetime({ offset: true }).optional(), max_posts: z.number().int().min(1).max(100).default(50), batch: profileBatch.optional() }).strict(),
  get_profile_engagers: z.object({ tracker_id: identifier, include_unqualified: z.boolean().default(false), include_inactive: z.boolean().default(false), ...paging }).strict(),
  draft_engagement_outreach: z.object({ tracker_id: identifier, person_id: identifier, channel: z.enum(['email', 'linkedin']), offer: z.string().trim().min(1).max(500), call_to_action: z.string().trim().min(1).max(300), engagement_key: identifier.optional() }).strict(),
}
export type TrackerConfig = z.infer<typeof trackerConfig>
export type Engager = z.infer<typeof engagerSchema>
export type ProfileBatch = z.infer<typeof profileBatch>
export type ProfilePost = z.infer<typeof profilePost>
export type Engagement = z.infer<typeof engagementSchema>
export type ProfileTool = keyof typeof profileSchemas
