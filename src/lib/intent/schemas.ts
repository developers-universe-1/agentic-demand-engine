import { z } from 'zod'
export const identifier = z.string().min(1).max(120).regex(/^[a-zA-Z0-9_-]+$/)
const term = z.string().trim().min(1).max(100)
export const criteriaSchema = z.object({
  titles: z.array(term).max(50).default([]), industries: z.array(term).max(50).default([]), companySizes: z.array(term).max(50).default([]),
}).strict()
const httpUrl = z.url().refine(value => ['http:', 'https:'].includes(new URL(value).protocol), 'Expected HTTP(S) evidence URL')
export const evidenceSchema = z.object({
  id: identifier, text: z.string().min(1).max(4000), source_url: httpUrl,
  published_at: z.iso.datetime({ offset: true }),
  source: z.enum(['linkedin', 'reddit', 'x', 'web', 'import']).default('import'),
}).strict()
export const prospectSchema = z.object({
  person_id: identifier, name: z.string().min(1).max(300), profile_url: httpUrl.optional(),
  title: z.string().max(300).optional(), company: z.string().max(300).optional(),
  industry: z.string().max(300).optional(), companySize: z.string().max(100).optional(),
  signals: z.array(evidenceSchema).min(1).max(20),
}).strict()
export const intentSchemas = {
  save_targeting: z.object({ targeting_id: identifier, name: z.string().min(1).max(200), criteria: criteriaSchema }).strict(),
  get_targeting: z.object({ targeting_id: identifier }).strict(),
  plan_intent_search: z.object({
    request: z.string().min(3).max(2000), targeting_id: identifier.optional(), criteria: criteriaSchema.optional(),
    keywords: z.array(term).max(30).default([]), exclude_keywords: z.array(term).max(30).default([]),
    sources: z.array(z.enum(['linkedin', 'reddit', 'x', 'web', 'import'])).max(5).default([]),
    since: z.iso.datetime({ offset: true }).optional(), until: z.iso.datetime({ offset: true }).optional(),
    min_fit_score: z.number().int().min(0).max(100).default(0),
    min_intent_score: z.number().int().min(0).max(100).default(50),
    limit: z.number().int().min(1).max(500).default(50),
  }).strict(),
  run_intent_search: z.object({ plan_id: identifier, records: z.array(prospectSchema).max(500) }).strict(),
  get_intent_search: z.object({ run_id: identifier, offset: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(100).default(50) }).strict(),
  save_intent_results: z.object({ run_id: identifier, list_id: identifier, name: z.string().min(1).max(200), person_ids: z.array(identifier).min(1).max(500) }).strict(),
  get_intent_list: z.object({ list_id: identifier, offset: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(100).default(50) }).strict(),
}
export type IntentTool = keyof typeof intentSchemas
export type Criteria = z.infer<typeof criteriaSchema>
export type Prospect = z.infer<typeof prospectSchema>
