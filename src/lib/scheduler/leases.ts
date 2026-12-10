import { randomUUID } from 'node:crypto'
import { database } from '../intent/store'
export const JOB_LEASE_MS = 120000
export function claimJobLease(table: 'monitors' | 'profile_trackers', id: string, now = Date.now(), onlyIfDue = false) {
  if (!['monitors', 'profile_trackers'].includes(table)) throw new Error('Unsupported scheduler table')
  const deep = table === 'monitors' ? ' OR next_deep_due<=?' : ''
  const args: (string | number)[] = [randomUUID(), now + JOB_LEASE_MS, id, now, onlyIfDue ? 1 : 0, now]
  if (deep) args.push(now)
  const result = database().prepare(`UPDATE ${table} SET lease_token=?,lease_until=? WHERE id=? AND status='active' AND lease_until<=? AND (?=0 OR next_due<=?${deep})`).run(...args)
  return result.changes ? String(args[0]) : undefined
}
