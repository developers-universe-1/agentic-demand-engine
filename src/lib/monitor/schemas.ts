import { z } from 'zod'
import { criteriaSchema, evidenceSchema, identifier, prospectSchema } from '../intent/schemas'
const term = z.string().trim().min(1).max(100)
const terms = z.array(term).max(50).default([])
const companyDomain = z.string().trim().min(3).max(253).regex(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,63}$/i, 'Use a domain such as example.org, without a URL or path')
export const monitorSignal = evidenceSchema.extend({ context: z.enum(['first_party', 'company_event', 'unknown']).default('unknown') }).strict()
export const monitorRecord = prospectSchema.extend({
  company_domain: companyDomain.optional(),
  signals: z.array(monitorSignal).min(1).max(20),
}).strict()
export const monitorSpec = z.object({
  name: z.string().trim().min(1).max(200), request: z.string().trim().min(3).max(2000),
  criteria: criteriaSchema, keywords: z.array(term).min(1).max(30), exclude_keywords: terms,
  exclude_person_ids: z.array(z.string().min(1).max(300)).max(200).default([]),
  exclude_profiles: z.array(z.url()).max(200).default([]), exclude_companies: terms,
  exclude_company_domains: z.array(companyDomain).max(200).default([]),
  source_ids: z.array(identifier).max(5).default([]), audience_id: identifier,
  intent_mode: z.enum(['buyer_request', 'company_event']).default('buyer_request'),
  min_fit_score: z.number().int().min(0).max(100).default(0), min_intent_score: z.number().int().min(0).max(100).default(50),
  interval_minutes: z.number().int().min(15).max(1440).default(60),
  deep_interval_hours: z.number().int().min(6).max(168).default(12),
  lookback_hours: z.number().int().min(1).max(720).default(168),
  deep_lookback_hours: z.number().int().min(1).max(2160).default(720),
  overlap_hours: z.number().int().min(1).max(168).default(24),
}).strict()
const idInput = z.object({ monitor_id: identifier }).strict()
const page = { offset: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(100).default(25) }
export const monitorSchemas = {
  preview_intent_monitor: z.object({ config: monitorSpec }).strict(),
  create_intent_monitor: z.object({ config: monitorSpec }).strict(),
  update_intent_monitor: z.object({ monitor_id: identifier, expected_revision: z.number().int().min(1), config: monitorSpec }).strict(),
  list_intent_monitors: z.object(page).strict(),
  pause_intent_monitor: idInput,
  resume_intent_monitor: idInput,
  run_intent_monitor_once: z.object({ monitor_id: identifier, records: z.array(monitorRecord).max(500).optional() }).strict(),
  get_intent_monitor: idInput,
  list_intent_monitor_events: z.object({ monitor_id: identifier, decision: z.enum(['matched', 'review', 'rejected', 'blocked']).optional(), ...page }).strict(),
  review_intent_monitor_event: z.object({ monitor_id: identifier, event_id: identifier, verdict: z.enum(['approve', 'reject']), reason: z.string().trim().min(3).max(1000) }).strict(),
}
export type MonitorSpec = z.infer<typeof monitorSpec>
export type MonitorRecord = z.infer<typeof monitorRecord>
export type MonitorSignal = z.infer<typeof monitorSignal>
export type MonitorTool = keyof typeof monitorSchemas
