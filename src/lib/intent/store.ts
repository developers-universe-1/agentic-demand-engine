import Database from 'better-sqlite3'
import { mkdirSync, chmodSync } from 'node:fs'
import { resolve, join } from 'node:path'

let connection: Database.Database | undefined
let activePath: string | undefined
export function database() {
  const directory = resolve(process.env.DEMAND_DATA_DIR || join(process.cwd(), '.data'))
  const path = join(directory, 'intent.sqlite')
  if (connection && activePath === path) return connection
  connection?.close()
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  connection = new Database(path, { timeout: 5000 })
  activePath = path
  chmodSync(path, 0o600)
  connection.pragma('journal_mode = WAL')
  connection.exec('CREATE TABLE IF NOT EXISTS intent_documents (kind TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(kind, id))')
  return connection
}
export function getDocument<T>(kind: string, id: string): T | undefined {
  const row = database().prepare('SELECT body FROM intent_documents WHERE kind = ? AND id = ?').get(kind, id) as { body: string } | undefined
  return row ? JSON.parse(row.body) as T : undefined
}
export function putDocument(kind: string, id: string, value: unknown) {
  database().prepare('INSERT INTO intent_documents(kind, id, body) VALUES (?, ?, ?) ON CONFLICT(kind, id) DO UPDATE SET body=excluded.body').run(kind, id, JSON.stringify(value))
}
export function closeStore() { connection?.close(); connection = undefined; activePath = undefined }
