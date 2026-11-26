// SQLite storage (Node's built-in node:sqlite). One file on disk; every change persists.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
export const DB_PATH = path.join(DATA_DIR, 'growth-center.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = OFF;');

// A second, read-only handle used by the AI analyst's SQL tool. It cannot write.
let ro = null;
export function readOnlyDb() {
  if (!ro) ro = new DatabaseSync(DB_PATH, { readOnly: true });
  return ro;
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS team (id TEXT PRIMARY KEY, name TEXT, role TEXT);
CREATE TABLE IF NOT EXISTS colleges (
  id TEXT PRIMARY KEY, name TEXT, zone TEXT, distance_km REAL, enrolment_est INTEGER, enrolment_basis TEXT,
  is_host INTEGER DEFAULT 0, is_hub INTEGER DEFAULT 0, priority TEXT DEFAULT 'normal', notes TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS segments (
  id TEXT PRIMARY KEY, name TEXT, description TEXT, addressable_est INTEGER, reachable_est INTEGER, basis TEXT);
CREATE TABLE IF NOT EXISTS campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, type TEXT, target_audience TEXT, target_colleges TEXT,
  owner_id TEXT, start_date TEXT, end_date TEXT, budget INTEGER DEFAULT 0,
  target_reach INTEGER DEFAULT 0, target_registrations INTEGER DEFAULT 0, target_attendees INTEGER DEFAULT 0,
  stretch_registrations INTEGER DEFAULT 0, stretch_attendees INTEGER DEFAULT 0, stretch_budget INTEGER DEFAULT 0,
  plan_show_rate REAL DEFAULT 0.7, stretch_show_rate REAL DEFAULT 0.75,
  arrive_d1 REAL DEFAULT 0.34, arrive_d2 REAL DEFAULT 0.33, arrive_d3 REAL DEFAULT 0.33,
  presence_d1 REAL DEFAULT 0.5, presence_d2 REAL DEFAULT 0.5, presence_d3 REAL DEFAULT 0.5,
  status TEXT DEFAULT 'planned', decision TEXT DEFAULT '', notes TEXT DEFAULT '',
  data_source TEXT DEFAULT 'user', created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS creators (
  id TEXT PRIMARY KEY, handle TEXT, college_id TEXT, campaign_id INTEGER, ref_code TEXT, follower_band TEXT, status TEXT DEFAULT 'active');
CREATE TABLE IF NOT EXISTS performance (
  id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, campaign_id INTEGER NOT NULL,
  college_id TEXT, segment_id TEXT, creator_id TEXT,
  reach INTEGER DEFAULT 0, visits INTEGER DEFAULT 0, registrations INTEGER DEFAULT 0, confirmed INTEGER DEFAULT 0,
  cancelled INTEGER DEFAULT 0, attended INTEGER DEFAULT 0, footfall INTEGER DEFAULT 0, spend INTEGER DEFAULT 0,
  data_source TEXT DEFAULT 'user', note TEXT DEFAULT '', created_at TEXT);
CREATE INDEX IF NOT EXISTS idx_perf_date ON performance(date);
CREATE INDEX IF NOT EXISTS idx_perf_campaign ON performance(campaign_id);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, description TEXT DEFAULT '', campaign_id INTEGER, owner_id TEXT,
  due_date TEXT, status TEXT DEFAULT 'todo', priority TEXT DEFAULT 'medium', next_action TEXT DEFAULT '', notes TEXT DEFAULT '',
  origin TEXT DEFAULT 'user', created_at TEXT, updated_at TEXT, completed_at TEXT);
CREATE TABLE IF NOT EXISTS competitions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, campaign_id INTEGER, name TEXT, art_form TEXT, prize_inr INTEGER DEFAULT 0,
  entries INTEGER DEFAULT 0, participants INTEGER DEFAULT 0, colleges_represented INTEGER DEFAULT 0,
  supporter_regs INTEGER DEFAULT 0, status TEXT DEFAULT 'open', data_source TEXT DEFAULT 'simulated');
CREATE TABLE IF NOT EXISTS experiences (
  id INTEGER PRIMARY KEY AUTOINCREMENT, campaign_id INTEGER, name TEXT, kind TEXT, cost_inr INTEGER DEFAULT 0, funded_by TEXT,
  interest_regs INTEGER DEFAULT 0, zone_visits INTEGER DEFAULT 0, repeat_visitors INTEGER DEFAULT 0, avg_dwell_min INTEGER DEFAULT 0,
  data_source TEXT DEFAULT 'simulated');
CREATE TABLE IF NOT EXISTS artist_poll (
  id INTEGER PRIMARY KEY AUTOINCREMENT, option_label TEXT, genre TEXT, tier TEXT, est_fee_inr INTEGER DEFAULT 0,
  votes INTEGER DEFAULT 0, voters_registered INTEGER DEFAULT 0, selected INTEGER DEFAULT 0, data_source TEXT DEFAULT 'simulated');
CREATE TABLE IF NOT EXISTS activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT, actor TEXT, action TEXT, entity TEXT, entity_id TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT, role TEXT, content TEXT, meta TEXT);
CREATE TABLE IF NOT EXISTS pending_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT, kind TEXT, payload TEXT, status TEXT DEFAULT 'proposed', result TEXT DEFAULT '');
`;

export const APP_TABLES = ['settings', 'team', 'colleges', 'segments', 'campaigns', 'creators', 'performance', 'tasks',
  'competitions', 'experiences', 'artist_poll', 'activity_log', 'chat_messages', 'pending_actions'];

export const nowIso = () => new Date().toISOString();
export const all = (sql, ...p) => db.prepare(sql).all(...p);
export const get = (sql, ...p) => db.prepare(sql).get(...p);
export const run = (sql, ...p) => db.prepare(sql).run(...p);

export function getSetting(key, fallback = null) {
  const r = get('SELECT value FROM settings WHERE key = ?', key);
  if (!r) return fallback;
  try { return JSON.parse(r.value); } catch { return r.value; }
}
export function setSetting(key, value) {
  run('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
}
export function logActivity(actor, action, entity, entityId, detail) {
  run('INSERT INTO activity_log(ts, actor, action, entity, entity_id, detail) VALUES(?,?,?,?,?,?)',
    nowIso(), actor, action, entity, String(entityId ?? ''), typeof detail === 'string' ? detail : JSON.stringify(detail ?? ''));
}
export function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}
