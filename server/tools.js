// Tools the AI Growth Analyst can call. Each one reads the live database through analytics.js, so answers
// always reflect the current data. Write actions are never applied here: they become proposals a human confirms.
import { Worker } from 'node:worker_threads';
import { all, get, run, DB_PATH, nowIso, getSetting } from './db.js';
import * as A from './analytics.js';

const round = v => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 10000) / 10000 : v);
const slim = (obj, keys) => Object.fromEntries(keys.filter(k => obj[k] !== undefined).map(k => [k, round(obj[k])]));
const validDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');

export function resolveCampaign(ref) {
  if (ref == null || ref === '') return null;
  const rows = all('SELECT id, code, name FROM campaigns');
  const s = String(ref).toLowerCase().trim();
  return rows.find(r => String(r.id) === s) || rows.find(r => (r.code || '').toLowerCase() === s) || rows.find(r => r.name.toLowerCase() === s) ||
    rows.find(r => r.name.toLowerCase().includes(s) || s.includes(r.name.toLowerCase())) ||
    rows.find(r => s.split(/\s+/).some(w => w.length > 3 && r.name.toLowerCase().includes(w))) || null;
}
export function resolveOwner(ref) {
  if (!ref) return null;
  const rows = all('SELECT id, name, role FROM team');
  const s = String(ref).toLowerCase().trim();
  return rows.find(r => r.id.toLowerCase() === s) || rows.find(r => r.name.toLowerCase() === s) || rows.find(r => r.name.toLowerCase().includes(s) || s.includes(r.name.toLowerCase().split(' ')[0])) || null;
}

const CAMP_KEYS = ['id', 'code', 'name', 'type', 'owner_name', 'status', 'decision', 'start_date', 'end_date', 'budget', 'spend', 'budget_used', 'target_reach', 'reach',
  'visits', 'target_registrations', 'registrations', 'expected_regs_to_date', 'reg_pace', 'regs_7d', 'confirmed', 'confirm_rate', 'cancelled', 'target_attendees', 'attended',
  'expected_attendees_to_date', 'show_pace', 'show_rate_of_due', 'no_show_rate_of_due', 'plan_show_rate', 'arrival_share_due', 'att_conv', 'reg_conv', 'visit_conv', 'cpr', 'cpa', 'plan_cpa', 'open_tasks', 'overdue_tasks', 'last_entry'];

// Unambiguous cost names for the model: "to date" (partial during the festival) versus projected versus planned.
function costLabels(c, fc) {
  const { cpa, cpr, plan_cpa, ...rest } = c;
  // Amounts are also given in lakh so the model never has to regroup digits itself (2,00,000 is 2.0 lakh, not 2,000,000).
  const lakh = v => (typeof v === 'number' ? Math.round(v / 1000) / 100 : undefined);
  return { ...rest, budget_lakh: lakh(c.budget), spend_lakh: lakh(c.spend), cost_per_registration: cpr, cost_per_attendee_to_date: cpa, projected_cost_per_attendee: round(fc?.projected_cpa), planned_cost_per_attendee: plan_cpa, forecast_final_attendees: fc?.forecast };
}

export function diagnose(campaignRef, asOf) {
  const camp = resolveCampaign(campaignRef);
  if (!camp) return { error: `No campaign matches "${campaignRef}".` };
  const m = A.campaignMetrics(asOf).find(r => r.id === camp.id);
  const ctx = A.context(asOf);
  const fc = A.forecast('base', asOf).campaigns.find(r => r.id === camp.id);
  const gapRows = dim => A.breakdown(dim, asOf, { campaign_id: camp.id }).map(r => ({
    name: r.name, registrations: r.registrations, confirm_rate: round(r.confirm_rate), attended: r.attended,
    expected_by_now: r.expected_attendees_to_date, show_pace: round(r.show_pace), attendee_gap: r.attended - r.expected_attendees_to_date,
    ...(dim === 'college' ? { zone: r.zone, distance_km: r.distance_km } : {}),
  }));
  const zones = gapRows('zone').sort((a, b) => a.attendee_gap - b.attendee_gap);
  const colleges = gapRows('college').filter(r => r.registrations >= 20).sort((a, b) => a.attendee_gap - b.attendee_gap);
  const totalGap = m.attended - m.expected_attendees_to_date;
  return {
    as_of: ctx.asOf, phase: ctx.phase, campaign: costLabels(slim(m, CAMP_KEYS), fc),
    attendee_gap_vs_plan_to_date: totalGap,
    forecast_final_attendees: fc.forecast, target_attendees: m.target_attendees, forecast_gap: fc.forecast - m.target_attendees,
    gap_by_zone: zones, worst_colleges: colleges.slice(0, 6), best_colleges: colleges.slice(-3).reverse(),
    segments: gapRows('segment'),
    open_tasks: A.tasksView(asOf).filter(t => t.campaign_id === camp.id && t.status !== 'done').map(t => slim(t, ['id', 'title', 'owner_name', 'due_date', 'status', 'priority', 'overdue'])),
    notes: ['expected_by_now = registrations x plan show rate x share of arrivals planned up to the as-of day (assumption from the campaign plan).',
      ctx.phase === 'pre' ? 'The festival has not started: there is no actual attendance yet, only registrations and confirmations.' : 'attended = verified gate admissions logged so far (actual).',
      'The data records where registrants come from (college, zone, segment, creator) but not WHY someone did not show up; causes are hypotheses to test.'],
  };
}

export const TOOL_DEFS = [
  { name: 'get_overview', description: 'Festival-wide funnel as of a date: reach, visits, registrations, confirmed, actual attendees, conversion rates, no-show estimate, budget, cost per registration/attendee, targets, base and stretch forecast totals and per-day capacity.',
    parameters: { type: 'object', properties: { as_of: { type: 'string', description: 'Optional YYYY-MM-DD. Defaults to the app as-of date.' } } } },
  { name: 'get_campaigns', description: 'Per-campaign metrics: targets vs actuals, registration pace, confirmation rate, arrivals vs plan (show_pace), costs, budget, tasks. Optionally one campaign.',
    parameters: { type: 'object', properties: { campaign: { type: 'string', description: 'Optional campaign id, code or name' }, as_of: { type: 'string' } } } },
  { name: 'get_breakdown', description: 'Registrations, confirmations, attendance and arrival pace grouped by college, zone, segment, creator or campaign. Use for college-, creator- and audience-level questions.',
    parameters: { type: 'object', properties: { dimension: { type: 'string', enum: ['college', 'zone', 'segment', 'creator', 'campaign'] }, campaign: { type: 'string' }, zone: { type: 'string' }, segment: { type: 'string' },
      sort_by: { type: 'string', description: 'registrations | attended | show_pace | confirm_rate | att_conv' }, order: { type: 'string', enum: ['asc', 'desc'] }, limit: { type: 'integer' }, min_registrations: { type: 'integer' }, as_of: { type: 'string' } }, required: ['dimension'] } },
  { name: 'diagnose_campaign', description: 'Root-cause view for one campaign: where the attendance gap versus plan comes from, ranked by zone, college (with distance) and segment, plus confirmation rates, forecast and open tasks. Use this for any question about which colleges or zones drive a campaign gap.',
    parameters: { type: 'object', properties: { campaign: { type: 'string' }, as_of: { type: 'string' } }, required: ['campaign'] } },
  { name: 'get_forecast', description: 'Attendance forecast for the base or stretch scenario, with the assumptions used. what_if lets you test changes WITHOUT saving them.',
    parameters: { type: 'object', properties: { scenario: { type: 'string', enum: ['base', 'stretch'] }, as_of: { type: 'string' },
      what_if: { type: 'object', properties: { no_show_delta_pp: { type: 'number', description: 'Percentage points added to no-show (positive = worse)' }, carry_over: { type: 'number', description: '0-1: how much of the observed arrival gap persists' },
        day_caps: { type: 'array', items: { type: 'integer' }, description: 'Venue cap for each festival day, in order' },
        campaigns: { type: 'array', items: { type: 'object', properties: { campaign: { type: 'string' }, show_rate: { type: 'number' }, extra_regs: { type: 'integer' } }, required: ['campaign'] } } } } } } },
  { name: 'get_decisions', description: 'Rule-based scale / change / stop verdict per campaign with the signals and thresholds behind each.', parameters: { type: 'object', properties: { as_of: { type: 'string' } } } },
  { name: 'get_tasks', description: 'Tasks with owner, deadline, status, priority, campaign; flags overdue ones.',
    parameters: { type: 'object', properties: { status: { type: 'string', description: 'todo | in_progress | blocked | done | open' }, campaign: { type: 'string' }, overdue_only: { type: 'boolean' } } } },
  { name: 'get_program_data', description: 'Programme-level tables: competitions (entries, prize money, supporters), carnival experiences (cost, visits, repeat visitors, dwell) or the artist preference poll.',
    parameters: { type: 'object', properties: { kind: { type: 'string', enum: ['competitions', 'experiences', 'artist_poll'] } }, required: ['kind'] } },
  { name: 'get_historical_benchmark', description: 'ORIGINAL CampusFest 2025 dataset: the first tool to call for any historical question. Funnel per campaign as of a date (registrations, confirmed and attended as separate counts; deduplicated, external people only, verified admissions), registration status totals, targets in force and data-quality counts.',
    parameters: { type: 'object', properties: { as_of: { type: 'string', description: 'YYYY-MM-DD between 2025-01-15 and 2025-04-20. Defaults to the end of the history.' } } } },
  { name: 'run_sql', description: 'Last resort: run one read-only SQLite SELECT, ONLY when no other tool covers the question (the other tools already apply plan show rates, arrival timing and dedup rules correctly). Max 200 rows returned. See the data dictionary in your instructions.',
    parameters: { type: 'object', properties: { query: { type: 'string' }, purpose: { type: 'string', description: 'One line on what this query answers' } }, required: ['query'] } },
  { name: 'propose_task', description: 'Propose a task for the team. It is NOT created until the user confirms it in the app.',
    parameters: { type: 'object', properties: { title: { type: 'string' }, description: { type: 'string', description: 'What to do and the evidence behind it' }, campaign: { type: 'string' }, owner: { type: 'string', description: 'Team member name or id' },
      due_date: { type: 'string', description: 'YYYY-MM-DD' }, priority: { type: 'string', enum: ['low', 'medium', 'high'] }, next_action: { type: 'string' } }, required: ['title', 'campaign', 'owner', 'due_date'] } },
  { name: 'propose_campaign_update', description: 'Propose a change to a campaign (status, scale/change/stop decision, budget, targets, notes). NOT applied until the user confirms.',
    parameters: { type: 'object', properties: { campaign: { type: 'string' }, reason: { type: 'string' }, status: { type: 'string', enum: ['planned', 'active', 'paused', 'stopped', 'completed'] }, decision: { type: 'string', enum: ['scale', 'change', 'stop', 'hold'] },
      budget: { type: 'integer' }, target_registrations: { type: 'integer' }, target_attendees: { type: 'integer' }, notes: { type: 'string' } }, required: ['campaign', 'reason'] } },
];

export function execTool(name, args = {}) {
  const asOf = validDate(args.as_of) ? args.as_of : undefined;
  switch (name) {
    case 'get_overview': {
      const o = A.overview(asOf);
      return { ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v)])), budget_lakh: Math.round(o.budget / 1000) / 100, spend_lakh: Math.round(o.spend / 1000) / 100,
        forecast_base: mapRound(o.forecast_base), forecast_stretch: mapRound(o.forecast_stretch),
        notes: ['reach_summed adds campaign reach and can count a person twice; reach_unique_est applies the dedup factor (assumption).',
          'show_pace = actual attendees / attendees expected by the as-of day at plan show rates.', o.phase === 'pre' ? 'Festival not started: attended is 0 by definition.' : ''] };
    }
    case 'get_campaigns': {
      let rows = A.campaignMetrics(asOf);
      if (args.campaign) { const c = resolveCampaign(args.campaign); if (!c) return { error: `No campaign matches "${args.campaign}".`, available: rows.map(r => r.name) }; rows = rows.filter(r => r.id === c.id); }
      const dec = Object.fromEntries(A.decisions(asOf).map(d => [d.campaign_id, d]));
      const fc = Object.fromEntries(A.forecast('base', asOf).campaigns.map(f => [f.id, f]));
      return { as_of: A.context(asOf).asOf, campaigns: rows.map(r => ({ ...costLabels(slim(r, CAMP_KEYS), fc[r.id]), rule_verdict: dec[r.id]?.verdict, stalled: dec[r.id]?.stalled, notes: args.campaign ? r.notes : undefined })),
        notes: ['cost_per_attendee_to_date is partial while the festival is running; compare projected_cost_per_attendee (budget / forecast attendees) with planned_cost_per_attendee.'] };
    }
    case 'get_breakdown': {
      const f = {};
      if (args.campaign) { const c = resolveCampaign(args.campaign); if (!c) return { error: `No campaign matches "${args.campaign}".` }; f.campaign_id = c.id; }
      if (args.zone) f.zone = args.zone[0].toUpperCase() + args.zone.slice(1).toLowerCase();
      if (args.segment) { const s = all('SELECT id, name FROM segments').find(x => x.id.toLowerCase() === args.segment.toLowerCase() || x.name.toLowerCase().includes(args.segment.toLowerCase())); if (s) f.segment_id = s.id; }
      let rows = A.breakdown(args.dimension, asOf, f);
      if (args.min_registrations) rows = rows.filter(r => r.registrations >= args.min_registrations);
      const key = args.sort_by || 'registrations', dir = args.order === 'asc' ? 1 : -1;
      rows.sort((a, b) => ((a[key] ?? -Infinity) - (b[key] ?? -Infinity)) * dir);
      const total = rows.length;
      rows = rows.slice(0, Math.min(args.limit || 25, 60));
      return { as_of: A.context(asOf).asOf, dimension: args.dimension, filters: f, total_groups: total, rows: rows.map(r => slim(r, ['key', 'name', 'zone', 'distance_km', 'enrolment_est', 'enrolment_basis', 'college_name', 'ref_code', 'status', 'registrations', 'confirmed', 'confirm_rate', 'attended', 'expected_attendees_to_date', 'show_pace', 'att_conv', 'footfall', 'spend', 'cpr', 'cpa', 'regs_per_1000_students', 'addressable_est', 'reachable_est'])) };
    }
    case 'diagnose_campaign': return diagnose(args.campaign, asOf);
    case 'get_forecast': {
      let ov = null;
      if (args.what_if) {
        const w = args.what_if; ov = {};
        if (typeof w.no_show_delta_pp === 'number') ov.no_show_delta_pp = w.no_show_delta_pp;
        if (typeof w.carry_over === 'number') ov.carry_over = w.carry_over;
        if (Array.isArray(w.day_caps)) ov.capacity = getSetting('capacity').map((d, i) => ({ ...d, cap: Number(w.day_caps[i] ?? d.cap) }));
        if (Array.isArray(w.campaigns)) { ov.campaigns = {}; for (const c of w.campaigns) { const r = resolveCampaign(c.campaign); if (r) ov.campaigns[r.id] = { ...(c.show_rate != null ? { show_rate: c.show_rate } : {}), ...(c.extra_regs != null ? { extra_regs: c.extra_regs } : {}) }; } }
      }
      const f = A.forecast(args.scenario || 'base', asOf, ov);
      let comparison;
      if (ov) {
        const b0 = A.forecast(args.scenario || 'base', asOf).totals, pick = t => ({ forecast_unique: t.forecast_unique, target: t.target, gap: t.gap, turned_away_at_cap: t.turned_away_at_cap, footfall: t.footfall, capacity: t.capacity });
        comparison = { without_what_if: pick(b0), with_what_if: pick(f.totals), change_in_forecast_unique: f.totals.forecast_unique - b0.forecast_unique,
          note: 'Quote the "without" figures as the current forecast. The target is capped by venue capacity, so it also moves when day caps change.' };
      }
      return { scenario: f.scenario, as_of: f.as_of, phase: f.phase, what_if_applied: !!ov, saved: false, comparison, assumptions: f.assumptions, totals: mapRound(f.totals),
        campaigns: f.campaigns.map(r => slim(r, ['name', 'registrations', 'extra_regs', 'extra_basis', 'show_rate', 'show_basis', 'attended', 'pace', 'forecast', 'target', 'projected_cpa', 'method'])),
        days: f.days.map(d => slim(d, ['date', 'label', 'kind', 'cap', 'demand', 'footfall', 'utilisation', 'over'])), labels: f.labels };
    }
    case 'get_decisions': return { as_of: A.context(asOf).asOf, thresholds: getSetting('thresholds'), decisions: A.decisions(asOf).map(d => ({ ...slim(d, ['name', 'verdict', 'accepted_decision', 'stalled', 'days_live', 'forecast_attendees', 'target_attendees']), reasons: d.reasons, signals: d.signals.map(s => s.text) })) };
    case 'get_tasks': {
      let rows = A.tasksView(asOf);
      if (args.campaign) { const c = resolveCampaign(args.campaign); if (c) rows = rows.filter(t => t.campaign_id === c.id); }
      if (args.status === 'open') rows = rows.filter(t => t.status !== 'done'); else if (args.status) rows = rows.filter(t => t.status === args.status);
      if (args.overdue_only) rows = rows.filter(t => t.overdue);
      return { as_of: A.context(asOf).asOf, count: rows.length, tasks: rows.map(t => slim(t, ['id', 'title', 'campaign_name', 'owner_name', 'due_date', 'status', 'priority', 'next_action', 'overdue', 'days_overdue', 'origin'])) };
    }
    case 'get_program_data': {
      const t = { competitions: 'competitions', experiences: 'experiences', artist_poll: 'artist_poll' }[args.kind];
      if (!t) return { error: 'kind must be competitions, experiences or artist_poll' };
      return { kind: args.kind, data_source: 'simulated unless edited by the user', rows: all(`SELECT * FROM ${t}`) };
    }
    case 'get_historical_benchmark': {
      if (args.as_of && !validDate(args.as_of)) return { error: 'as_of must be YYYY-MM-DD' };
      const h = A.historical(args.as_of);
      return { ...h, campaigns: h.campaigns.map(mapRound), totals: mapRound(h.totals) };
    }
    case 'run_sql': return runSql(args.query);
    case 'propose_task': return proposeTask(args);
    case 'propose_campaign_update': return proposeCampaignUpdate(args);
    default: return { error: `Unknown tool ${name}` };
  }
}
const mapRound = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v)]));

const SQL_TIMEOUT_MS = 5000;
export function runSql(query) {
  const q = String(query || '').trim().replace(/;+\s*$/, '');
  if (!/^(select|with)\b/i.test(q)) return { error: 'Only a single SELECT (or WITH ... SELECT) statement is allowed.' };
  if (q.includes(';')) return { error: 'One statement only.' };
  return new Promise(resolve => {
    const worker = new Worker(new URL('./sqlworker.js', import.meta.url), { workerData: { dbPath: DB_PATH, query: q } });
    const timer = setTimeout(() => { worker.terminate(); resolve({ error: `Query stopped after ${SQL_TIMEOUT_MS / 1000} seconds. Simplify it (filter first, avoid joining performance to itself) or use the dedicated tools.` }); }, SQL_TIMEOUT_MS);
    worker.once('message', m => {
      clearTimeout(timer); worker.terminate();
      if (m.error) return resolve({ error: `SQL error: ${m.error}` });
      const truncated = m.rows.length > 200;
      resolve({ row_count: Math.min(m.rows.length, 200), truncated, rows: m.rows.slice(0, 200).map(mapRound) });
    });
    worker.once('error', e => { clearTimeout(timer); resolve({ error: `SQL error: ${e.message}` }); });
  });
}

function proposeTask(a) {
  const camp = resolveCampaign(a.campaign), owner = resolveOwner(a.owner);
  const problems = [];
  if (!a.title) problems.push('title is required');
  if (!camp) problems.push(`campaign "${a.campaign}" not found`);
  if (!owner) problems.push(`owner "${a.owner}" not found; team: ${all('SELECT name FROM team').map(t => t.name).join(', ')}`);
  if (!validDate(a.due_date)) problems.push('due_date must be YYYY-MM-DD');
  if (problems.length) return { error: problems.join('; ') };
  const payload = { title: a.title, description: a.description || '', campaign_id: camp.id, campaign_name: camp.name, owner_id: owner.id, owner_name: owner.name, due_date: a.due_date,
    priority: ['low', 'medium', 'high'].includes(a.priority) ? a.priority : 'medium', next_action: a.next_action || '' };
  const r = run("INSERT INTO pending_actions(ts, kind, payload, status) VALUES (?, 'task', ?, 'proposed')", nowIso(), JSON.stringify(payload));
  return { proposal_id: Number(r.lastInsertRowid), status: 'awaiting_user_confirmation', proposal: payload, note: 'Shown to the user as a card with Confirm and Dismiss. Do not say the task exists yet.' };
}

function proposeCampaignUpdate(a) {
  const camp = resolveCampaign(a.campaign);
  if (!camp) return { error: `campaign "${a.campaign}" not found` };
  const changes = {};
  for (const k of ['status', 'decision', 'notes']) if (typeof a[k] === 'string' && a[k]) changes[k] = a[k];
  for (const k of ['budget', 'target_registrations', 'target_attendees']) if (Number.isFinite(a[k]) && a[k] >= 0) changes[k] = Math.round(a[k]);
  if (!Object.keys(changes).length) return { error: 'No valid change supplied.' };
  const current = get('SELECT status, decision, budget, target_registrations, target_attendees FROM campaigns WHERE id = ?', camp.id);
  const payload = { campaign_id: camp.id, campaign_name: camp.name, changes, current: Object.fromEntries(Object.keys(changes).filter(k => k !== 'notes').map(k => [k, current[k]])), reason: a.reason || '' };
  const r = run("INSERT INTO pending_actions(ts, kind, payload, status) VALUES (?, 'campaign_update', ?, 'proposed')", nowIso(), JSON.stringify(payload));
  return { proposal_id: Number(r.lastInsertRowid), status: 'awaiting_user_confirmation', proposal: payload, note: 'Shown to the user as a card with Confirm and Dismiss. Not applied yet.' };
}
