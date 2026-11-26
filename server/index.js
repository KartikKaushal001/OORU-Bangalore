// OORU '27 Growth Center — API server. Author: Kartik Kaushal.
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { ROOT, DB_PATH, all, get, run, getSetting, setSetting, logActivity, nowIso, tx } from './db.js';

try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* no .env file: rely on real environment variables */ }

const { ensureSeeded, resetApp } = await import('./seed.js');
const A = await import('./analytics.js');
const AI = await import('./ai.js');

if (process.argv.includes('--reset-only')) { ensureSeeded(); resetApp(); console.log('Demo data reset.'); process.exit(0); }
const seeded = ensureSeeded();

const app = express();
app.set('trust proxy', 1); // behind a host's proxy the visitor's address arrives in X-Forwarded-For
app.use(express.json({ limit: '1mb' }));

// The analyst calls a paid-for API with the owner's key, so a public deployment limits how often it can be asked.
const chatHits = new Map();
const CHAT_WINDOW_MS = 10 * 60 * 1000, CHAT_PER_VISITOR = Number(process.env.CHAT_LIMIT_PER_VISITOR || 25), CHAT_TOTAL = Number(process.env.CHAT_LIMIT_TOTAL || 150);
function chatAllowed(ip) {
  const now = Date.now();
  for (const [k, list] of chatHits) { const keep = list.filter(t => now - t < CHAT_WINDOW_MS); if (keep.length) chatHits.set(k, keep); else chatHits.delete(k); }
  const mine = chatHits.get(ip) || [], total = [...chatHits.values()].reduce((n, l) => n + l.length, 0);
  if (mine.length >= CHAT_PER_VISITOR || total >= CHAT_TOTAL) return false;
  chatHits.set(ip, [...mine, now]);
  return true;
}

const num = (v, d = 0) => (v === '' || v == null || !Number.isFinite(Number(v)) ? d : Number(v));
const int = (v, d = 0) => Math.round(num(v, d));
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(d));
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const wrap = fn => (req, res) => { try { const r = fn(req, res); if (r && typeof r.then === 'function') r.catch(e => bad(res, e.message, 500)); } catch (e) { bad(res, e.message, 500); } };

function state() {
  const asOf = getSetting('as_of');
  return {
    author: 'Kartik Kaushal', ai: AI.aiStatus(),
    settings: { as_of: asOf, fest: getSetting('fest'), capacity: getSetting('capacity'), thresholds: getSetting('thresholds'), scenarios: getSetting('scenarios'), reach_dedup_factor: getSetting('reach_dedup_factor') },
    team: all('SELECT * FROM team ORDER BY id'), colleges: all('SELECT * FROM colleges ORDER BY is_host DESC, name'), segments: all('SELECT * FROM segments'),
    creators_total: get('SELECT COUNT(*) n FROM creators').n,
    campaigns: A.campaignMetrics(asOf), overview: A.overview(asOf), trend: A.trend(asOf),
    breakdowns: { college: A.breakdown('college', asOf), zone: A.breakdown('zone', asOf), segment: A.breakdown('segment', asOf), creator: A.breakdown('creator', asOf) },
    forecast: { base: A.forecast('base', asOf), stretch: A.forecast('stretch', asOf) },
    decisions: A.decisions(asOf), tasks: A.tasksView(asOf),
    competitions: all('SELECT * FROM competitions'), experiences: all('SELECT * FROM experiences'), artist_poll: all('SELECT * FROM artist_poll'),
    activity: all('SELECT * FROM activity_log ORDER BY id DESC LIMIT 40'), provenance: A.provenance(),
    pending_actions: all("SELECT * FROM pending_actions WHERE status = 'proposed' ORDER BY id DESC").map(p => ({ ...p, payload: JSON.parse(p.payload) })),
  };
}

app.get('/api/health', (req, res) => res.json({ ok: true, db: path.basename(DB_PATH), ai: AI.aiStatus() }));
app.get('/api/state', wrap((req, res) => res.json(state())));

// ---------- campaigns ----------
const CAMP_TEXT = ['name', 'type', 'target_audience', 'target_colleges', 'owner_id', 'start_date', 'end_date', 'status', 'decision', 'notes'];
const CAMP_INT = ['budget', 'target_reach', 'target_registrations', 'target_attendees', 'stretch_registrations', 'stretch_attendees', 'stretch_budget'];
const CAMP_REAL = ['plan_show_rate', 'stretch_show_rate', 'arrive_d1', 'arrive_d2', 'arrive_d3', 'presence_d1', 'presence_d2', 'presence_d3'];

function validateCampaign(b, partial) {
  if (!partial && !String(b.name || '').trim()) return 'Campaign name is required.';
  for (const k of ['start_date', 'end_date']) if (b[k] && !isDate(b[k])) return `${k} must be a date (YYYY-MM-DD).`;
  if (b.start_date && b.end_date && b.end_date < b.start_date) return 'End date is before start date.';
  for (const k of CAMP_INT) if (b[k] != null && b[k] !== '' && (!Number.isFinite(Number(b[k])) || Number(b[k]) < 0)) return `${k} must be a non-negative number.`;
  for (const k of CAMP_REAL) if (b[k] != null && b[k] !== '' && (num(b[k], -1) < 0 || num(b[k]) > 1)) return `${k} must be between 0 and 1.`;
  if (b.owner_id && !get('SELECT id FROM team WHERE id = ?', b.owner_id)) return 'Unknown owner.';
  return null;
}

app.post('/api/campaigns', wrap((req, res) => {
  const b = req.body || {}, err = validateCampaign(b, false);
  if (err) return bad(res, err);
  const regs = int(b.target_registrations), att = int(b.target_attendees);
  const show = b.plan_show_rate != null && b.plan_show_rate !== '' ? num(b.plan_show_rate) : (regs > 0 && att > 0 ? Math.min(1, att / regs) : 0.7);
  const ts = nowIso();
  const r = run(`INSERT INTO campaigns(code,name,type,target_audience,target_colleges,owner_id,start_date,end_date,budget,target_reach,target_registrations,target_attendees,
      stretch_registrations,stretch_attendees,stretch_budget,plan_show_rate,stretch_show_rate,arrive_d1,arrive_d2,arrive_d3,presence_d1,presence_d2,presence_d3,status,decision,notes,data_source,created_at,updated_at)
    VALUES (NULL,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'user',?,?)`,
    b.name.trim(), b.type || 'Other', b.target_audience || '', b.target_colleges || '', b.owner_id || 'T01', b.start_date || getSetting('as_of'), b.end_date || getSetting('fest').end,
    int(b.budget), int(b.target_reach), regs, att, int(b.stretch_registrations, Math.round(regs * 1.25)), int(b.stretch_attendees, Math.round(att * 1.25)), int(b.stretch_budget, int(b.budget)),
    show, num(b.stretch_show_rate, Math.min(1, show + 0.05)), num(b.arrive_d1, 0.34), num(b.arrive_d2, 0.33), num(b.arrive_d3, 0.33), num(b.presence_d1, 0.5), num(b.presence_d2, 0.5), num(b.presence_d3, 0.5),
    b.status || 'planned', b.decision || '', b.notes || '', ts, ts);
  logActivity('user', 'created', 'campaign', r.lastInsertRowid, b.name);
  res.json({ id: Number(r.lastInsertRowid), state: state() });
}));

function updateCampaign(id, b, actor = 'user') {
  const cur = get('SELECT * FROM campaigns WHERE id = ?', id);
  if (!cur) throw new Error('Campaign not found.');
  const sets = [], vals = [];
  for (const k of CAMP_TEXT) if (b[k] !== undefined) { sets.push(`${k} = ?`); vals.push(String(b[k] ?? '')); }
  for (const k of CAMP_INT) if (b[k] !== undefined && b[k] !== '') { sets.push(`${k} = ?`); vals.push(int(b[k])); }
  for (const k of CAMP_REAL) if (b[k] !== undefined && b[k] !== '') { sets.push(`${k} = ?`); vals.push(num(b[k])); }
  // Keep the plan show rate in step with the targets unless the caller set it explicitly.
  if ((b.target_registrations !== undefined || b.target_attendees !== undefined) && (b.plan_show_rate === undefined || b.plan_show_rate === '')) {
    const regs = b.target_registrations !== undefined && b.target_registrations !== '' ? int(b.target_registrations) : cur.target_registrations;
    const att = b.target_attendees !== undefined && b.target_attendees !== '' ? int(b.target_attendees) : cur.target_attendees;
    if (regs > 0 && att > 0) { sets.push('plan_show_rate = ?'); vals.push(Math.min(1, att / regs)); }
  }
  if (!sets.length) return cur;
  sets.push('updated_at = ?'); vals.push(nowIso());
  run(`UPDATE campaigns SET ${sets.join(', ')} WHERE id = ?`, ...vals, id);
  const changed = Object.keys(b).filter(k => [...CAMP_TEXT, ...CAMP_INT, ...CAMP_REAL].includes(k) && String(b[k]) !== String(cur[k]));
  logActivity(actor, 'updated', 'campaign', id, `${cur.name}: ${changed.map(k => `${k} ${cur[k]} -> ${b[k]}`).join('; ') || 'no field changes'}`);
  return get('SELECT * FROM campaigns WHERE id = ?', id);
}

app.put('/api/campaigns/:id', wrap((req, res) => {
  const err = validateCampaign(req.body || {}, true);
  if (err) return bad(res, err);
  if (req.body.name !== undefined && !String(req.body.name).trim()) return bad(res, 'Campaign name is required.');
  if (!get('SELECT id FROM campaigns WHERE id = ?', req.params.id)) return bad(res, 'Campaign not found.', 404);
  updateCampaign(Number(req.params.id), req.body);
  res.json({ state: state() });
}));

app.delete('/api/campaigns/:id', wrap((req, res) => {
  const c = get('SELECT * FROM campaigns WHERE id = ?', req.params.id);
  if (!c) return bad(res, 'Campaign not found.', 404);
  tx(() => {
    const n = run('DELETE FROM performance WHERE campaign_id = ?', c.id).changes;
    run('UPDATE tasks SET campaign_id = NULL WHERE campaign_id = ?', c.id);
    for (const t of ['competitions', 'experiences', 'creators']) run(`DELETE FROM ${t} WHERE campaign_id = ?`, c.id);
    run('DELETE FROM campaigns WHERE id = ?', c.id);
    logActivity('user', 'deleted', 'campaign', c.id, `${c.name} (and ${n} performance entries)`);
  });
  res.json({ state: state() });
}));

// Set a campaign's actual totals directly: stored as one dated adjustment entry so history stays auditable.
app.post('/api/campaigns/:id/actuals', wrap((req, res) => {
  const id = Number(req.params.id), asOf = getSetting('as_of');
  const cur = A.campaignMetrics(asOf).find(c => c.id === id);
  if (!cur) return bad(res, 'Campaign not found.', 404);
  const fields = ['reach', 'visits', 'registrations', 'confirmed', 'cancelled', 'attended', 'spend'];
  const delta = {};
  for (const f of fields) if (req.body[f] !== undefined && req.body[f] !== '') {
    if (!Number.isFinite(Number(req.body[f])) || Number(req.body[f]) < 0) return bad(res, `${f} must be a non-negative number.`);
    const d = int(req.body[f]) - cur[f]; if (d !== 0) delta[f] = d;
  }
  if (!Object.keys(delta).length) return res.json({ state: state(), changed: false });
  run(`INSERT INTO performance(date,campaign_id,reach,visits,registrations,confirmed,cancelled,attended,footfall,spend,data_source,note,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,'user',?,?)`,
    asOf, id, delta.reach || 0, delta.visits || 0, delta.registrations || 0, delta.confirmed || 0, delta.cancelled || 0, delta.attended || 0, delta.attended || 0, delta.spend || 0,
    req.body.note || 'Actual totals updated from the campaign form', nowIso());
  logActivity('user', 'updated actuals', 'campaign', id, `${cur.name}: ${Object.entries(delta).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v}`).join(', ')}`);
  res.json({ state: state(), changed: true });
}));

// ---------- performance entries ----------
const PERF_NUM = ['reach', 'visits', 'registrations', 'confirmed', 'cancelled', 'attended', 'footfall', 'spend'];
app.get('/api/performance', wrap((req, res) => {
  const where = ['1=1'], p = [];
  if (req.query.campaign_id) { where.push('p.campaign_id = ?'); p.push(Number(req.query.campaign_id)); }
  if (req.query.source) { where.push('p.data_source = ?'); p.push(req.query.source); }
  const limit = Math.min(int(req.query.limit, 50), 200), offset = int(req.query.offset, 0);
  const rows = all(`SELECT p.*, k.name college_name, s.name segment_name, cr.ref_code FROM performance p LEFT JOIN colleges k ON k.id = p.college_id
    LEFT JOIN segments s ON s.id = p.segment_id LEFT JOIN creators cr ON cr.id = p.creator_id WHERE ${where.join(' AND ')} ORDER BY p.date DESC, p.id DESC LIMIT ? OFFSET ?`, ...p, limit, offset);
  res.json({ rows, total: get(`SELECT COUNT(*) n FROM performance p WHERE ${where.join(' AND ')}`, ...p).n });
}));

function perfBody(b) {
  if (!isDate(b.date)) return { err: 'Date is required (YYYY-MM-DD).' };
  if (!get('SELECT id FROM campaigns WHERE id = ?', b.campaign_id)) return { err: 'Choose a campaign.' };
  for (const k of PERF_NUM) if (b[k] != null && b[k] !== '' && !Number.isFinite(Number(b[k]))) return { err: `${k} must be a number.` };
  if (b.college_id && !get('SELECT id FROM colleges WHERE id = ?', b.college_id)) return { err: 'Unknown college.' };
  if (b.segment_id && !get('SELECT id FROM segments WHERE id = ?', b.segment_id)) return { err: 'Unknown segment.' };
  const v = Object.fromEntries(PERF_NUM.map(k => [k, int(b[k])]));
  if (v.footfall < v.attended) v.footfall = v.attended; // every first-time attendee is also an admission
  if (PERF_NUM.every(k => v[k] === 0)) return { err: 'Enter at least one number.' };
  return { v };
}
function advanceAsOf(date) {
  if (date > getSetting('as_of')) { setSetting('as_of', date); logActivity('system', 'advanced as-of date', 'settings', 'as_of', date); return true; }
  return false;
}
app.post('/api/performance', wrap((req, res) => {
  const b = req.body || {}, { err, v } = perfBody(b);
  if (err) return bad(res, err);
  const r = run(`INSERT INTO performance(date,campaign_id,college_id,segment_id,creator_id,reach,visits,registrations,confirmed,cancelled,attended,footfall,spend,data_source,note,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'user',?,?)`, b.date, Number(b.campaign_id), b.college_id || null, b.segment_id || null, b.creator_id || null,
    v.reach, v.visits, v.registrations, v.confirmed, v.cancelled, v.attended, v.footfall, v.spend, b.note || '', nowIso());
  const advanced = advanceAsOf(b.date);
  logActivity('user', 'logged performance', 'performance', r.lastInsertRowid, `${get('SELECT name FROM campaigns WHERE id = ?', b.campaign_id).name} on ${b.date}: ${PERF_NUM.filter(k => v[k]).map(k => `${k} ${v[k]}`).join(', ')}`);
  res.json({ id: Number(r.lastInsertRowid), as_of_advanced: advanced, state: state() });
}));
app.put('/api/performance/:id', wrap((req, res) => {
  const cur = get('SELECT * FROM performance WHERE id = ?', req.params.id);
  if (!cur) return bad(res, 'Entry not found.', 404);
  const b = { ...cur, ...req.body }, { err, v } = perfBody(b);
  if (err) return bad(res, err);
  run(`UPDATE performance SET date=?, college_id=?, segment_id=?, reach=?, visits=?, registrations=?, confirmed=?, cancelled=?, attended=?, footfall=?, spend=?, note=?, data_source='user' WHERE id=?`,
    b.date, b.college_id || null, b.segment_id || null, v.reach, v.visits, v.registrations, v.confirmed, v.cancelled, v.attended, v.footfall, v.spend, b.note || '', cur.id);
  advanceAsOf(b.date);
  logActivity('user', 'edited performance', 'performance', cur.id, `entry ${cur.id} on ${b.date}`);
  res.json({ state: state() });
}));
app.delete('/api/performance/:id', wrap((req, res) => {
  const cur = get('SELECT * FROM performance WHERE id = ?', req.params.id);
  if (!cur) return bad(res, 'Entry not found.', 404);
  run('DELETE FROM performance WHERE id = ?', cur.id);
  logActivity('user', 'deleted performance', 'performance', cur.id, `entry ${cur.id} (${cur.date})`);
  res.json({ state: state() });
}));

// ---------- tasks ----------
const TASK_STATUS = ['todo', 'in_progress', 'blocked', 'done'], PRIORITY = ['low', 'medium', 'high'];
function validateTask(b, partial) {
  if (!partial && !String(b.title || '').trim()) return 'Task title is required.';
  if (b.title !== undefined && !String(b.title).trim()) return 'Task title is required.';
  if (b.due_date && !isDate(b.due_date)) return 'Deadline must be a date (YYYY-MM-DD).';
  if (b.status && !TASK_STATUS.includes(b.status)) return 'Unknown status.';
  if (b.priority && !PRIORITY.includes(b.priority)) return 'Unknown priority.';
  if (b.owner_id && !get('SELECT id FROM team WHERE id = ?', b.owner_id)) return 'Unknown owner.';
  if (b.campaign_id && !get('SELECT id FROM campaigns WHERE id = ?', b.campaign_id)) return 'Unknown campaign.';
  return null;
}
function createTask(b, origin = 'user') {
  const ts = nowIso();
  const r = run(`INSERT INTO tasks(title,description,campaign_id,owner_id,due_date,status,priority,next_action,notes,origin,created_at,updated_at,completed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    b.title.trim(), b.description || '', b.campaign_id ? Number(b.campaign_id) : null, b.owner_id || 'T01', b.due_date || getSetting('as_of'), b.status || 'todo', b.priority || 'medium',
    b.next_action || '', b.notes || '', origin, ts, ts, b.status === 'done' ? ts : null);
  logActivity(origin === 'ai' ? 'ai (confirmed by user)' : 'user', 'created', 'task', r.lastInsertRowid, b.title);
  return Number(r.lastInsertRowid);
}
app.post('/api/tasks', wrap((req, res) => {
  const err = validateTask(req.body || {}, false);
  if (err) return bad(res, err);
  res.json({ id: createTask(req.body), state: state() });
}));
app.put('/api/tasks/:id', wrap((req, res) => {
  const cur = get('SELECT * FROM tasks WHERE id = ?', req.params.id);
  if (!cur) return bad(res, 'Task not found.', 404);
  const b = req.body || {}, err = validateTask(b, true);
  if (err) return bad(res, err);
  const sets = [], vals = [];
  for (const k of ['title', 'description', 'owner_id', 'due_date', 'status', 'priority', 'next_action', 'notes']) if (b[k] !== undefined) { sets.push(`${k} = ?`); vals.push(b[k]); }
  if (b.campaign_id !== undefined) { sets.push('campaign_id = ?'); vals.push(b.campaign_id ? Number(b.campaign_id) : null); }
  if (b.status && b.status !== cur.status) { sets.push('completed_at = ?'); vals.push(b.status === 'done' ? nowIso() : null); }
  if (sets.length) { sets.push('updated_at = ?'); vals.push(nowIso()); run(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`, ...vals, cur.id); }
  logActivity('user', b.status && b.status !== cur.status ? `status ${cur.status} -> ${b.status}` : 'updated', 'task', cur.id, b.title || cur.title);
  res.json({ state: state() });
}));
app.delete('/api/tasks/:id', wrap((req, res) => {
  const cur = get('SELECT * FROM tasks WHERE id = ?', req.params.id);
  if (!cur) return bad(res, 'Task not found.', 404);
  run('DELETE FROM tasks WHERE id = ?', cur.id);
  logActivity('user', 'deleted', 'task', cur.id, cur.title);
  res.json({ state: state() });
}));

// ---------- settings, colleges, programme tables ----------
app.put('/api/settings', wrap((req, res) => {
  const b = req.body || {}, fest = getSetting('fest');
  if (b.as_of !== undefined) {
    if (!isDate(b.as_of) || b.as_of < fest.launch || b.as_of > fest.end) return bad(res, `As-of date must be between ${fest.launch} and ${fest.end}.`);
    setSetting('as_of', b.as_of);
  }
  if (b.capacity !== undefined) {
    const cur = getSetting('capacity');
    if (!Array.isArray(b.capacity) || b.capacity.length !== cur.length || b.capacity.some(c => !Number.isFinite(Number(c.cap)) || Number(c.cap) <= 0)) return bad(res, 'Each festival day needs a positive capacity.');
    setSetting('capacity', cur.map((d, i) => ({ ...d, cap: int(b.capacity[i].cap) })));
  }
  if (b.thresholds !== undefined) {
    const cur = getSetting('thresholds'), next = { ...cur };
    for (const k of Object.keys(cur)) if (b.thresholds[k] !== undefined) { if (!Number.isFinite(Number(b.thresholds[k])) || Number(b.thresholds[k]) < 0) return bad(res, `Threshold ${k} must be a non-negative number.`); next[k] = Number(b.thresholds[k]); }
    setSetting('thresholds', next);
  }
  if (b.scenarios !== undefined) {
    const cur = getSetting('scenarios');
    for (const key of ['base', 'stretch']) if (b.scenarios[key]) {
      const s = b.scenarios[key];
      if (s.carry_over !== undefined) cur[key].carry_over = Math.max(0, Math.min(1, num(s.carry_over, cur[key].carry_over)));
      if (s.no_show_delta_pp !== undefined) cur[key].no_show_delta_pp = Math.max(-50, Math.min(50, num(s.no_show_delta_pp, 0)));
      if (s.campaigns !== undefined) {
        const out = {};
        for (const [id, o] of Object.entries(s.campaigns || {})) {
          const e = {};
          if (o.show_rate !== undefined && o.show_rate !== '' && o.show_rate !== null) e.show_rate = Math.max(0, Math.min(1, num(o.show_rate)));
          if (o.extra_regs !== undefined && o.extra_regs !== '' && o.extra_regs !== null) e.extra_regs = Math.max(0, int(o.extra_regs));
          if (Object.keys(e).length) out[id] = e;
        }
        cur[key].campaigns = out;
      }
    }
    setSetting('scenarios', cur);
  }
  if (b.reach_dedup_factor !== undefined) setSetting('reach_dedup_factor', Math.max(0.1, Math.min(1, num(b.reach_dedup_factor, 0.77))));
  logActivity('user', 'updated', 'settings', Object.keys(b).join(','), JSON.stringify(b).slice(0, 300));
  res.json({ state: state() });
}));
app.put('/api/colleges/:id', wrap((req, res) => {
  const c = get('SELECT * FROM colleges WHERE id = ?', req.params.id);
  if (!c) return bad(res, 'College not found.', 404);
  const pr = ['high', 'normal', 'low'].includes(req.body.priority) ? req.body.priority : c.priority;
  run('UPDATE colleges SET priority = ?, notes = ? WHERE id = ?', pr, req.body.notes ?? c.notes, c.id);
  logActivity('user', 'updated', 'college', c.id, `${c.name}: priority ${pr}`);
  res.json({ state: state() });
}));
const PROGRAM = { competitions: ['prize_inr', 'entries', 'participants', 'colleges_represented', 'supporter_regs'], experiences: ['cost_inr', 'interest_regs', 'zone_visits', 'repeat_visitors', 'avg_dwell_min'], artist_poll: ['est_fee_inr', 'votes', 'voters_registered'] };
app.put('/api/program/:kind/:id', wrap((req, res) => {
  const fields = PROGRAM[req.params.kind];
  if (!fields) return bad(res, 'Unknown table.', 404);
  const cur = get(`SELECT * FROM ${req.params.kind} WHERE id = ?`, req.params.id);
  if (!cur) return bad(res, 'Row not found.', 404);
  const sets = [], vals = [];
  for (const f of fields) if (req.body[f] !== undefined && req.body[f] !== '') { if (!Number.isFinite(Number(req.body[f])) || Number(req.body[f]) < 0) return bad(res, `${f} must be a non-negative number.`); sets.push(`${f} = ?`); vals.push(int(req.body[f])); }
  if (sets.length) { run(`UPDATE ${req.params.kind} SET ${sets.join(', ')}, data_source = 'user' WHERE id = ?`, ...vals, cur.id); logActivity('user', 'updated', req.params.kind, cur.id, cur.name || cur.option_label); }
  res.json({ state: state() });
}));

app.get('/api/historical', wrap((req, res) => {
  if (req.query.as_of && !isDate(req.query.as_of)) return bad(res, 'as_of must be YYYY-MM-DD.');
  res.json(A.historical(req.query.as_of));
}));

// ---------- AI analyst ----------
app.get('/api/chat', wrap((req, res) => res.json({ messages: AI.chatHistory(), ai: AI.aiStatus() })));
app.post('/api/chat', wrap(async (req, res) => {
  if (!String(req.body?.message || '').trim()) return bad(res, 'Type a question first.');
  if (!chatAllowed(req.ip || 'unknown')) return bad(res, 'The analyst has answered a lot of questions in the last few minutes. Please try again shortly.', 429);
  const msg = await AI.chat(req.body.message);
  res.json({ message: msg, state: state() });
}));
app.delete('/api/chat', wrap((req, res) => {
  run('DELETE FROM chat_messages'); run("UPDATE pending_actions SET status = 'dismissed' WHERE status = 'proposed'");
  res.json({ messages: [] });
}));
app.post('/api/actions/:id/:verb', wrap((req, res) => {
  const p = get('SELECT * FROM pending_actions WHERE id = ?', req.params.id);
  if (!p) return bad(res, 'Proposal not found.', 404);
  if (p.status !== 'proposed') return bad(res, `This proposal was already ${p.status}.`);
  const payload = { ...JSON.parse(p.payload), ...(req.body?.edits || {}) };
  if (req.params.verb === 'dismiss') {
    run("UPDATE pending_actions SET status = 'dismissed' WHERE id = ?", p.id);
    run("INSERT INTO chat_messages(ts, role, content, meta) VALUES (?, 'event', ?, '{}')", nowIso(), `User dismissed proposal #${p.id}. Nothing was changed.`);
    return res.json({ status: 'dismissed', state: state() });
  }
  if (req.params.verb !== 'confirm') return bad(res, 'Unknown action.', 404);
  let result;
  if (p.kind === 'task') {
    const err = validateTask(payload, false);
    if (err) return bad(res, err);
    const id = createTask(payload, 'ai');
    result = `Task #${id} "${payload.title}" created for ${payload.owner_name}, due ${payload.due_date}.`;
  } else {
    const err = validateCampaign(payload.changes, true);
    if (err) return bad(res, err);
    updateCampaign(payload.campaign_id, payload.changes, 'ai (confirmed by user)');
    result = `Campaign "${payload.campaign_name}" updated: ${Object.entries(payload.changes).map(([k, v]) => `${k} = ${v}`).join(', ')}.`;
  }
  run("UPDATE pending_actions SET status = 'confirmed', result = ?, payload = ? WHERE id = ?", result, JSON.stringify(payload), p.id);
  run("INSERT INTO chat_messages(ts, role, content, meta) VALUES (?, 'event', ?, '{}')", nowIso(), `User confirmed proposal #${p.id}. ${result}`);
  res.json({ status: 'confirmed', result, state: state() });
}));

app.post('/api/reset', wrap((req, res) => { resetApp(); res.json({ state: state() }); }));

// ---------- static front end ----------
const dist = path.join(ROOT, 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  app.get('/', (req, res) => res.type('text').send('Front end not built yet. Run: npm run build'));
}

const PORT = Number(process.env.PORT || 8787);
app.listen(PORT, () => console.log(`OORU '27 Growth Center on http://localhost:${PORT}  (historical registrations: ${seeded.hist}, performance rows: ${seeded.perf}, AI: ${AI.aiStatus().mode})`));
