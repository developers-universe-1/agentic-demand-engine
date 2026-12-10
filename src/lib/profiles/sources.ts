import { z } from 'zod'
import { resolve, dirname } from 'node:path'
import { readBoundedFile } from '../monitor/sources'
import { readPublicText } from '../providers/public-http'
import { identifier } from '../intent/schemas'
import { profileBatch } from './schemas'
const base = z.object({ id: identifier, namespace: identifier, label: z.string().min(1).max(200) })
const sourceSchema = z.discriminatedUnion('type', [base.extend({ type: z.literal('file'), path: z.string().min(1).max(2000) }).strict(), base.extend({ type: z.literal('https_json'), url: z.url() }).strict()])
export type ProfileSource = z.infer<typeof sourceSchema>
export async function profileSources(): Promise<ProfileSource[]> {
  const file = process.env.DEMAND_PROFILE_SOURCES
  if (!file) return []
  const data = z.array(sourceSchema).max(50).parse(JSON.parse(await readBoundedFile(file)))
  if (new Set(data.map(item => item.id)).size !== data.length) throw new Error('Profile source IDs must be unique')
  return data.map(source => source.type === 'file' ? { ...source, path: resolve(dirname(resolve(file)), source.path) } : source)
}
export async function collectProfileSource(source: ProfileSource) {
  const text = source.type === 'file' ? await readBoundedFile(source.path) : await readPublicText(source.url, 'application/json')
  return profileBatch.parse(JSON.parse(text))
}
