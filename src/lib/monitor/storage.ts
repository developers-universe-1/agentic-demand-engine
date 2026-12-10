import { database } from '../intent/store'
import type { MonitorSpec, MonitorRecord, MonitorSignal } from './schemas'
import type { IntentResult } from '../intent/engine'
export interface MonitorRow {
  id: string; revision: number; status: 'paused' | 'active'; config: string;
  next_due: number; next_deep_due: number; lease_token: string | null; lease_until: number;
  last_run_at: number | null; last_error: string | null;
}
export type Decision = 'matched' | 'review' | 'rejected' | 'blocked'
export interface EventBody { record: MonitorRecord; signal: MonitorSignal; result?: IntentResult; reason: string; reviewer_reason?: string }
export interface EventRow { id: string; monitor_id: string; revision: number; source_id: string; decision: Decision; delivery: string; created_at: number; body: string }
const initialized = new WeakSet<object>()
export function monitorDb() {
  const db = database()
  if (initialized.has(db)) return db
  db.exec(`
    CREATE TABLE IF NOT EXISTS monitors (
      id TEXT PRIMARY KEY, revision INTEGER NOT NULL, status TEXT NOT NULL, config TEXT NOT NULL,
      next_due INTEGER NOT NULL, next_deep_due INTEGER NOT NULL, lease_token TEXT, lease_until INTEGER NOT NULL DEFAULT 0,
      last_run_at INTEGER, last_error TEXT
    );
    CREATE TABLE IF NOT EXISTS monitor_source_state (
      monitor_id TEXT NOT NULL, revision INTEGER NOT NULL, source_id TEXT NOT NULL,
      cursor INTEGER NOT NULL DEFAULT 0, failures INTEGER NOT NULL DEFAULT 0, next_retry INTEGER NOT NULL DEFAULT 0,
      last_success INTEGER, last_error TEXT, PRIMARY KEY (monitor_id, revision, source_id)
    );
    CREATE TABLE IF NOT EXISTS monitor_events (
      id TEXT NOT NULL, monitor_id TEXT NOT NULL, revision INTEGER NOT NULL, source_id TEXT NOT NULL,
      decision TEXT NOT NULL, delivery TEXT NOT NULL, created_at INTEGER NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY(monitor_id, id)
    );
    CREATE TABLE IF NOT EXISTS monitor_outbox (
      monitor_id TEXT NOT NULL, event_id TEXT NOT NULL, revision INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'pending',
      PRIMARY KEY(monitor_id, event_id)
    );
    CREATE TABLE IF NOT EXISTS monitor_runs (
      id TEXT PRIMARY KEY, monitor_id TEXT NOT NULL, created_at INTEGER NOT NULL, body TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS monitor_events_page ON monitor_events(monitor_id, created_at, id);
    CREATE INDEX IF NOT EXISTS monitors_due ON monitors(status, next_due);
  `)
  initialized.add(db)
  return db
}
export function requireMonitor(id: string): MonitorRow {
  const row = monitorDb().prepare('SELECT * FROM monitors WHERE id = ?').get(id) as MonitorRow | undefined
  if (!row) throw new Error(`Monitor not found: ${id}`)
  return row
}
export function configOf(row: MonitorRow): MonitorSpec { return JSON.parse(row.config) }
