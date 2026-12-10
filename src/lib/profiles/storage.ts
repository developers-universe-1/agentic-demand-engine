import { database } from '../intent/store'
import type { TrackerConfig, Engager, ProfilePost, Engagement } from './schemas'
export interface TrackerRow { id: string; revision: number; status: 'paused' | 'active'; config: string; next_due: number; lease_token: string | null; lease_until: number; last_run_at: number | null; last_error: string | null }
export interface PersonBody { attributes: Partial<Engager>; attribute_times: Record<string, number> }
export interface PostRow { tracker_id: string; post_key: string; observed_at: number; body: string }
export interface ClaimRow { tracker_id: string; event_key: string; source_id: string; post_key: string; person_id: string; kind: 'comment' | 'reaction'; state: 'active' | 'removed'; observed_at: number; first_observed_at: number; body: string; body_hash: string }
export interface ClaimBody { engagement: Engagement; post_url: string; post_text: string }
const initialized = new WeakSet<object>()
export function profileDb() {
  const db = database()
  if (initialized.has(db)) return db
  db.exec(`
    CREATE TABLE IF NOT EXISTS profile_trackers (id TEXT PRIMARY KEY,revision INTEGER NOT NULL,status TEXT NOT NULL,config TEXT NOT NULL,next_due INTEGER NOT NULL,lease_token TEXT,lease_until INTEGER NOT NULL DEFAULT 0,last_run_at INTEGER,last_error TEXT);
    CREATE TABLE IF NOT EXISTS profile_people (person_id TEXT PRIMARY KEY,body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS profile_person_aliases (namespace TEXT NOT NULL,external_id TEXT NOT NULL,person_id TEXT NOT NULL,profile_url TEXT,PRIMARY KEY(namespace,external_id));
    CREATE TABLE IF NOT EXISTS profile_url_identities (profile_url TEXT PRIMARY KEY,person_id TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS profile_posts (tracker_id TEXT NOT NULL,post_key TEXT NOT NULL,observed_at INTEGER NOT NULL,body TEXT NOT NULL,PRIMARY KEY(tracker_id,post_key));
    CREATE TABLE IF NOT EXISTS profile_event_aliases (tracker_id TEXT NOT NULL,alias TEXT NOT NULL,event_key TEXT NOT NULL,PRIMARY KEY(tracker_id,alias));
    CREATE TABLE IF NOT EXISTS profile_claims (tracker_id TEXT NOT NULL,event_key TEXT NOT NULL,source_id TEXT NOT NULL,post_key TEXT NOT NULL,person_id TEXT NOT NULL,kind TEXT NOT NULL,state TEXT NOT NULL,observed_at INTEGER NOT NULL,first_observed_at INTEGER NOT NULL,body TEXT NOT NULL,body_hash TEXT NOT NULL,PRIMARY KEY(tracker_id,event_key,source_id));
    CREATE INDEX IF NOT EXISTS profile_claims_person ON profile_claims(tracker_id,person_id);
    CREATE TABLE IF NOT EXISTS profile_complete_snapshots (tracker_id TEXT NOT NULL,post_key TEXT NOT NULL,source_id TEXT NOT NULL,observed_at INTEGER NOT NULL,PRIMARY KEY(tracker_id,post_key,source_id));
    CREATE TABLE IF NOT EXISTS profile_source_state (tracker_id TEXT NOT NULL,revision INTEGER NOT NULL,source_id TEXT NOT NULL,cursor INTEGER NOT NULL DEFAULT 0,failures INTEGER NOT NULL DEFAULT 0,next_retry INTEGER NOT NULL DEFAULT 0,last_success INTEGER,last_error TEXT,PRIMARY KEY(tracker_id,revision,source_id));
    CREATE TABLE IF NOT EXISTS profile_outbox (tracker_id TEXT NOT NULL,person_id TEXT NOT NULL,revision INTEGER NOT NULL,state TEXT NOT NULL DEFAULT 'pending',PRIMARY KEY(tracker_id,person_id));
    CREATE TABLE IF NOT EXISTS profile_change_log (id INTEGER PRIMARY KEY AUTOINCREMENT,tracker_id TEXT NOT NULL,post_key TEXT NOT NULL,event_key TEXT,observed_at INTEGER NOT NULL,kind TEXT NOT NULL,body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS profile_runs (id TEXT PRIMARY KEY,tracker_id TEXT NOT NULL,created_at INTEGER NOT NULL,body TEXT NOT NULL);
  `)
  initialized.add(db)
  return db
}
export function requireTracker(id: string): TrackerRow {
  const row = profileDb().prepare('SELECT * FROM profile_trackers WHERE id=?').get(id) as TrackerRow | undefined
  if (!row) throw new Error(`Profile tracker not found: ${id}`)
  return row
}
export function trackerSpec(row: TrackerRow): TrackerConfig { return JSON.parse(row.config) }
export function readPerson(id: string): PersonBody { return JSON.parse((profileDb().prepare('SELECT body FROM profile_people WHERE person_id=?').get(id) as { body: string }).body) }
export function readPost(row: PostRow): ProfilePost { return JSON.parse(row.body) }
