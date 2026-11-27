// Every number the dashboard or the AI analyst shows is computed here from the performance table.
// Nothing is hardcoded: change a row, a target or an assumption and these functions return new numbers.
import { all, get, getSetting } from './db.js';
import { addDays, dateRange } from './seed.js';

const div = (a, b) => (b ? a / b : null);
const sum = (rows, k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function context(asOfInput) {
  const fest = getSetting('fest');
  const asOf = asOfInput || getSetting('as_of');
  const capacity = getSetting('capacity');
  const phase = asOf < fest.start ? 'pre' : asOf >= fest.end ? 'post' : 'live';
  const festDaysDone = capacity.filter(d => d.date <= asOf).length;
  return { fest, asOf, capacity, phase, festDaysDone, thresholds: getSetting('thresholds'), dedup: getSetting('reach_dedup_factor', 0.77) };
}

// Registration pacing curve learned from the ORIGINAL CampusFest 2025 data: cumulative share of external
// registrations by share of the registration window elapsed.
let curveCache = null;
export function registrationCurve() {
  if (curveCache) return curveCache;
  const rows = all(`SELECT substr(r.registered_at,1,10) d, COUNT(*) n FROM hist_registrations r JOIN hist_people p ON p.person_id = r.person_id
                    WHERE p.person_type = 'external' GROUP BY d ORDER BY d`);
  const ev = get('SELECT event_starts_at s FROM hist_event').s.slice(0, 10);
  const first = rows[0].d, span = daysBetween(first, ev), total = sum(rows, 'n');
  let cum = 0; const pts = [[0, 0]];
  for (const r of rows) { cum += r.n; pts.push([clamp((daysBetween(first, r.d) + 1) / span, 0, 1), cum / total]); }
  curveCache = x => {
    if (x <= 0) return 0; if (x >= 1) return 1;
    for (let i = 1; i < pts.length; i++) if (pts[i][0] >= x) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      return x1 === x0 ? y1 : y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
    return 1;
  };
  return curveCache;
}

function expectedRegShare(c, asOf, fest) {
  const close = addDays(fest.start, -1);
  if (!c.start_date || asOf < c.start_date) return 0;
  if (asOf >= close) return 1;
  const span = Math.max(1, daysBetween(c.start_date, close) + 1);
  return registrationCurve()((daysBetween(c.start_date, asOf) + 1) / span);
}
function arrivalShare(c, ctx) {
  const a = [c.arrive_d1, c.arrive_d2, c.arrive_d3];
  return clamp(a.slice(0, ctx.festDaysDone).reduce((s, v) => s + v, 0), 0, 1);
}

export function campaignMetrics(asOfInput) {
  const ctx = context(asOfInput), { asOf, fest } = ctx;
  const camps = all('SELECT c.*, t.name AS owner_name FROM campaigns c LEFT JOIN team t ON t.id = c.owner_id ORDER BY c.id');
  const agg = all(`SELECT campaign_id, SUM(reach) reach, SUM(visits) visits, SUM(registrations) registrations, SUM(confirmed) confirmed,
      SUM(cancelled) cancelled, SUM(attended) attended, SUM(footfall) footfall, SUM(spend) spend, MAX(date) last_entry,
      SUM(CASE WHEN date > ? THEN registrations ELSE 0 END) regs_7d,
      SUM(CASE WHEN date >= ? THEN registrations ELSE 0 END) regs_fest
    FROM performance WHERE date <= ? GROUP BY campaign_id`, addDays(asOf, -7), fest.start, asOf);
  const byId = Object.fromEntries(agg.map(r => [r.campaign_id, r]));
  const openTasks = all(`SELECT campaign_id, COUNT(*) open, SUM(CASE WHEN due_date < ? THEN 1 ELSE 0 END) overdue
    FROM tasks WHERE status != 'done' GROUP BY campaign_id`, asOf);
  const tById = Object.fromEntries(openTasks.map(r => [r.campaign_id, r]));
  return camps.map(c => {
    const a = byId[c.id] || {};
    const m = { reach: a.reach || 0, visits: a.visits || 0, registrations: a.registrations || 0, confirmed: a.confirmed || 0,
      cancelled: a.cancelled || 0, attended: a.attended || 0, footfall: a.footfall || 0, spend: a.spend || 0 };
    const expShare = expectedRegShare(c, asOf, fest), arr = arrivalShare(c, ctx);
    const expectedRegs = c.target_registrations * expShare;
    const due = m.registrations * c.plan_show_rate * arr; // attendees we should have seen by now, at plan show rate
    const dueRegs = m.registrations * arr;
    return {
      ...c, ...m,
      last_entry: a.last_entry || null, regs_7d: a.regs_7d || 0, regs_fest: a.regs_fest || 0,
      open_tasks: tById[c.id]?.open || 0, overdue_tasks: tById[c.id]?.overdue || 0,
      reg_conv: div(m.registrations, m.reach), visit_conv: div(m.registrations, m.visits), confirm_rate: div(m.confirmed, m.registrations),
      att_conv: div(m.attended, m.registrations),
      expected_regs_to_date: Math.round(expectedRegs), reg_pace: div(m.registrations, expectedRegs),
      arrival_share_due: arr, expected_attendees_to_date: Math.round(due), show_pace: due >= 1 ? m.attended / due : null,
      show_rate_of_due: dueRegs >= 1 ? m.attended / dueRegs : null,
      no_show_rate_of_due: dueRegs >= 1 ? 1 - m.attended / dueRegs : null,
      cpr: div(m.spend, m.registrations), cpa: div(m.spend, m.attended), plan_cpa: div(c.budget, c.target_attendees),
      budget_used: div(m.spend, c.budget), budget_left: c.budget - m.spend,
      reg_target_pct: div(m.registrations, c.target_registrations), att_target_pct: div(m.attended, c.target_attendees),
    };
  });
}

export function forecast(scenarioKey = 'base', asOfInput, overrides = null) {
  const ctx = context(asOfInput), { asOf, fest, capacity, phase } = ctx;
  const scenarios = getSetting('scenarios');
  const sc = { ...(scenarios[scenarioKey] || scenarios.base), ...(overrides || {}) };
  sc.campaigns = { ...((scenarios[scenarioKey] || {}).campaigns || {}), ...((overrides || {}).campaigns || {}) };
  const caps = (overrides && overrides.capacity) || capacity;
  const rows = campaignMetrics(asOf);
  const close = addDays(fest.start, -1);
  const daysToClose = Math.max(0, daysBetween(asOf, close));
  const festDaysLeft = caps.filter(d => d.date > asOf).length;
  const out = rows.map(r => {
    const o = sc.campaigns[r.id] || sc.campaigns[String(r.id)] || {};
    const baseShow = sc.rate_set === 'stretch' ? r.stretch_show_rate : r.plan_show_rate;
    const show = clamp((o.show_rate ?? baseShow) - (sc.no_show_delta_pp || 0) / 100, 0, 1);
    let autoExtra = 0, extraBasis = 'none';
    if (r.status === 'stopped' || r.status === 'completed') { autoExtra = 0; extraBasis = `campaign ${r.status}`; }
    else if (phase === 'pre') { autoExtra = Math.round(r.regs_7d / 7 * daysToClose); extraBasis = `last-7-day average (${(r.regs_7d / 7).toFixed(1)}/day) x ${daysToClose} days to close`; }
    else if (phase === 'live') { autoExtra = Math.round(r.regs_fest / Math.max(1, ctx.festDaysDone) * festDaysLeft); extraBasis = `on-spot registrations so far (${r.regs_fest}) per fest day x ${festDaysLeft} days left`; }
    const extra = o.extra_regs ?? autoExtra;
    const arr = r.arrival_share_due;
    let fc, pace = 1, method;
    if (phase === 'post') { fc = r.attended; method = 'actual (festival over)'; }
    else if (phase === 'pre') { fc = (r.registrations + extra) * show; method = '(registrations + expected) x show rate'; }
    else {
      const dueNow = r.registrations * show * arr;
      pace = dueNow >= 30 ? clamp(r.attended / dueNow, 0.3, 1.3) : 1;
      const remaining = (r.registrations * show * (1 - arr) + extra * show) * (1 - sc.carry_over * (1 - pace));
      fc = r.attended + remaining;
      method = 'actual so far + remaining registrants x show rate, adjusted by observed arrival pace';
    }
    return { id: r.id, code: r.code, name: r.name, registrations: r.registrations, extra_regs: extra, extra_auto: autoExtra, extra_basis: o.extra_regs != null ? 'user assumption' : extraBasis,
      show_rate: show, show_basis: o.show_rate != null ? 'user assumption' : (sc.rate_set === 'stretch' ? 'stretch plan rate' : 'plan rate'),
      attended: r.attended, arrival_share_due: arr, pace, forecast: Math.round(fc), target: sc.rate_set === 'stretch' ? r.stretch_attendees : r.target_attendees,
      budget: r.budget, spend: r.spend, projected_cpa: div(r.budget, Math.round(fc)), method,
      presence: [r.presence_d1, r.presence_d2, r.presence_d3], arrive: [r.arrive_d1, r.arrive_d2, r.arrive_d3] };
  });
  const actualFoot = Object.fromEntries(all('SELECT date, SUM(footfall) f FROM performance WHERE date <= ? AND date >= ? GROUP BY date', asOf, fest.start).map(r => [r.date, r.f]));
  let turnedAway = 0;
  const days = caps.map((d, i) => {
    if (d.date <= asOf) { const f = actualFoot[d.date] || 0; return { ...d, kind: 'actual', footfall: f, demand: f, utilisation: div(f, d.cap), over: Math.max(0, f - d.cap) }; }
    const demand = Math.round(out.reduce((s, r) => s + r.forecast * r.presence[i], 0));
    const firstTimers = out.reduce((s, r) => s + Math.max(0, r.forecast - r.attended) * (r.arrive[i] / Math.max(0.0001, r.arrive.slice(ctx.festDaysDone).reduce((x, y) => x + y, 0))), 0);
    const over = Math.max(0, demand - d.cap);
    if (over > 0 && demand > 0) turnedAway += over * (firstTimers / demand);
    return { ...d, kind: 'forecast', demand, footfall: Math.min(demand, d.cap), utilisation: div(Math.min(demand, d.cap), d.cap), over };
  });
  const demandUnique = sum(out, 'forecast');
  const unique = Math.round(demandUnique - turnedAway);
  // Target, capped by the venue: if planned demand exceeds a day cap, the reachable target shrinks in proportion.
  const rawTarget = sum(out, 'target');
  const tDemand = caps.map((d, i) => out.reduce((s, r) => s + r.target * r.presence[i], 0));
  const tAdmitted = caps.reduce((s, d, i) => s + Math.min(tDemand[i], d.cap), 0), tFoot = tDemand.reduce((s, v) => s + v, 0);
  const target = Math.round(tFoot > 0 ? rawTarget * tAdmitted / tFoot : rawTarget);
  const capTotal = sum(caps, 'cap'), foot = sum(days, 'footfall');
  return {
    scenario: scenarioKey, label: sc.label, as_of: asOf, phase,
    assumptions: { carry_over: sc.carry_over, no_show_delta_pp: sc.no_show_delta_pp || 0, rate_set: sc.rate_set, capacity: caps.map(d => ({ date: d.date, cap: d.cap })) },
    campaigns: out, days,
    totals: { registrations: sum(out, 'registrations'), extra_regs: sum(out, 'extra_regs'), attended_actual: sum(out, 'attended'),
      forecast_demand: demandUnique, turned_away_at_cap: Math.round(turnedAway), forecast_unique: unique, target, target_uncapped: rawTarget, gap: unique - target,
      pct_of_target: div(unique, target), footfall: foot, capacity: capTotal, capacity_utilisation: div(foot, capTotal),
      budget: sum(out, 'budget'), projected_cpa: div(sum(out, 'budget'), unique) },
    labels: { attended_actual: 'ACTUAL (verified gate scans to date)', forecast_unique: 'FORECAST', show_rate: 'ASSUMPTION unless overridden by the user', capacity: 'ASSUMPTION (venue cap)' },
  };
}

export function overview(asOfInput) {
  const ctx = context(asOfInput), rows = campaignMetrics(ctx.asOf);
  const t = k => sum(rows, k);
  const reach = t('reach'), regs = t('registrations'), att = t('attended');
  const dueRegs = rows.reduce((s, r) => s + r.registrations * r.arrival_share_due, 0);
  const due = t('expected_attendees_to_date');
  const base = forecast('base', ctx.asOf), stretch = forecast('stretch', ctx.asOf);
  const budget = t('budget'), spend = t('spend');
  return {
    as_of: ctx.asOf, phase: ctx.phase, fest: ctx.fest, fest_days_done: ctx.festDaysDone,
    reach_summed: reach, reach_unique_est: Math.round(reach * ctx.dedup), reach_dedup_factor: ctx.dedup,
    visits: t('visits'), registrations: regs, confirmed: t('confirmed'), cancelled: t('cancelled'), attended: att, footfall: t('footfall'),
    reg_conv_of_reach: div(regs, reach * ctx.dedup), reg_conv_of_visits: div(regs, t('visits')), confirm_rate: div(t('confirmed'), regs),
    att_conv_of_regs: div(att, regs), expected_attendees_to_date: due, show_pace: div(att, due),
    show_rate_of_due: dueRegs >= 1 ? att / dueRegs : null, no_show_rate_of_due: dueRegs >= 1 ? 1 - att / dueRegs : null,
    target_reach: t('target_reach'), target_registrations: t('target_registrations'), target_attendees: t('target_attendees'),
    stretch_attendees: t('stretch_attendees'), expected_regs_to_date: t('expected_regs_to_date'),
    budget, spend, budget_used: div(spend, budget), cpr: div(spend, regs), cpa: div(spend, att),
    forecast_base: base.totals, forecast_stretch: stretch.totals, days: base.days,
    repeat_visits: Math.max(0, t('footfall') - att),
  };
}

export function trend(asOfInput) {
  const ctx = context(asOfInput), { asOf, fest } = ctx;
  const camps = all('SELECT * FROM campaigns');
  const daily = Object.fromEntries(all(`SELECT date, SUM(registrations) r, SUM(confirmed) c, SUM(attended) a, SUM(reach) reach, SUM(spend) spend
    FROM performance WHERE date <= ? GROUP BY date`, asOf).map(r => [r.date, r]));
  const start = camps.reduce((m, c) => (c.start_date && c.start_date < m ? c.start_date : m), fest.launch);
  let r = 0, c = 0, a = 0, s = 0;
  return dateRange(start, asOf).map(d => {
    const x = daily[d] || {};
    r += x.r || 0; c += x.c || 0; a += x.a || 0; s += x.spend || 0;
    const expected = camps.reduce((t, cp) => t + cp.target_registrations * expectedRegShare(cp, d, fest), 0);
    return { date: d, regs_day: x.r || 0, attended_day: x.a || 0, registrations: r, confirmed: c, attended: a, spend: s, expected_registrations: Math.round(expected) };
  });
}

const DIMS = {
  college: { col: 'p.college_id', join: 'LEFT JOIN colleges d ON d.id = p.college_id', extra: 'd.name AS name, d.zone, d.distance_km, d.enrolment_est, d.enrolment_basis, d.is_hub, d.is_host, d.priority' },
  // the host campus is reported on its own line so a zone total describes partner campuses only
  zone: { col: "CASE WHEN d.is_host = 1 THEN 'Host campus' ELSE d.zone END", join: 'LEFT JOIN colleges d ON d.id = p.college_id', extra: "CASE WHEN d.is_host = 1 THEN 'Host campus' ELSE d.zone END AS name" },
  segment: { col: 'p.segment_id', join: 'LEFT JOIN segments d ON d.id = p.segment_id', extra: 'd.name AS name, d.addressable_est, d.reachable_est, d.description, d.basis' },
  creator: { col: 'p.creator_id', join: 'LEFT JOIN creators d ON d.id = p.creator_id LEFT JOIN colleges k ON k.id = d.college_id', extra: 'd.handle AS name, d.ref_code, d.follower_band, d.status, k.name AS college_name, k.zone' },
  campaign: { col: 'p.campaign_id', join: '', extra: 'c.name AS name' },
};

// Group registrations and attendance by a dimension. "expected_attendees_to_date" applies each campaign's plan show rate
// and arrival share, so a college fed by Day 3 campaigns is not flagged just because Day 3 has not happened yet.
export function breakdown(dim, asOfInput, filters = {}) {
  const ctx = context(asOfInput), D = DIMS[dim];
  if (!D) throw new Error(`Unknown dimension "${dim}". Use one of: ${Object.keys(DIMS).join(', ')}`);
  const where = ['p.date <= ?'], params = [ctx.asOf];
  if (filters.campaign_id) { where.push('p.campaign_id = ?'); params.push(Number(filters.campaign_id)); }
  if (filters.zone) { where.push('p.college_id IN (SELECT id FROM colleges WHERE zone = ?)'); params.push(filters.zone); }
  if (filters.segment_id) { where.push('p.segment_id = ?'); params.push(filters.segment_id); }
  if (dim === 'creator') where.push('p.creator_id IS NOT NULL');
  if (dim !== 'campaign') where.push('(p.registrations != 0 OR p.attended != 0 OR p.confirmed != 0 OR p.cancelled != 0 OR p.footfall != 0)');
  const rows = all(`SELECT ${D.col} AS key, ${D.extra}, p.campaign_id, c.plan_show_rate, c.arrive_d1, c.arrive_d2, c.arrive_d3,
      SUM(p.registrations) registrations, SUM(p.confirmed) confirmed, SUM(p.cancelled) cancelled, SUM(p.attended) attended, SUM(p.footfall) footfall,
      SUM(p.reach) reach, SUM(p.visits) visits, SUM(p.spend) spend
    FROM performance p JOIN campaigns c ON c.id = p.campaign_id ${D.join}
    WHERE ${where.join(' AND ')} GROUP BY ${D.col}, p.campaign_id`, ...params);
  const map = new Map();
  for (const r of rows) {
    const k = r.key ?? '(not captured)';
    const g = map.get(k) || { key: k, name: r.name ?? (dim === 'college' ? 'Non-partner / not captured' : '(not captured)'), registrations: 0, confirmed: 0, cancelled: 0, attended: 0, footfall: 0, reach: 0, visits: 0, spend: 0, expected_attendees_to_date: 0, due_regs: 0 };
    for (const f of ['zone', 'distance_km', 'enrolment_est', 'enrolment_basis', 'is_hub', 'is_host', 'priority', 'addressable_est', 'reachable_est', 'description', 'basis', 'ref_code', 'follower_band', 'status', 'college_name']) if (r[f] !== undefined) g[f] = r[f];
    for (const f of ['registrations', 'confirmed', 'cancelled', 'attended', 'footfall', 'reach', 'visits', 'spend']) g[f] += r[f] || 0;
    const arr = arrivalShare(r, ctx);
    g.expected_attendees_to_date += (r.registrations || 0) * r.plan_show_rate * arr;
    g.due_regs += (r.registrations || 0) * arr;
    map.set(k, g);
  }
  return [...map.values()].map(g => ({
    ...g, expected_attendees_to_date: Math.round(g.expected_attendees_to_date),
    confirm_rate: div(g.confirmed, g.registrations), att_conv: div(g.attended, g.registrations),
    show_pace: g.expected_attendees_to_date >= 1 ? g.attended / g.expected_attendees_to_date : null,
    show_rate_of_due: g.due_regs >= 1 ? g.attended / g.due_regs : null,
    cpr: div(g.spend, g.registrations), cpa: div(g.spend, g.attended),
    regs_per_1000_students: g.enrolment_est ? g.registrations / g.enrolment_est * 1000 : null,
  })).sort((a, b) => b.registrations - a.registrations);
}

export function tasksView(asOfInput) {
  const ctx = context(asOfInput);
  const rows = all(`SELECT t.*, c.name AS campaign_name, c.code AS campaign_code, m.name AS owner_name FROM tasks t
    LEFT JOIN campaigns c ON c.id = t.campaign_id LEFT JOIN team m ON m.id = t.owner_id ORDER BY (t.status = 'done'), t.due_date`);
  return rows.map(t => ({ ...t, overdue: t.status !== 'done' && !!t.due_date && t.due_date < ctx.asOf, days_overdue: t.status !== 'done' && t.due_date && t.due_date < ctx.asOf ? daysBetween(t.due_date, ctx.asOf) : 0 }));
}

// Scale / change / stop verdicts. Rules use the thresholds in settings; every verdict lists the numbers behind it.
export function decisions(asOfInput) {
  const ctx = context(asOfInput), th = ctx.thresholds;
  const fc = Object.fromEntries(forecast('base', ctx.asOf).campaigns.map(r => [r.id, r]));
  return campaignMetrics(ctx.asOf).map(r => {
    const f = fc[r.id], projCpa = f?.projected_cpa, planCpa = r.plan_cpa;
    const live = r.start_date ? daysBetween(r.start_date, ctx.asOf) : 0;
    const signals = [], reasons = [];
    const pct = v => (v == null ? 'n/a' : Math.round(v * 100) + '%');
    const N = v => Math.round(v).toLocaleString('en-IN');
    signals.push({ label: 'Registration pace vs plan curve', value: r.reg_pace, text: `${N(r.registrations)} vs ${N(r.expected_regs_to_date)} expected by now (${pct(r.reg_pace)})` });
    if (ctx.phase !== 'pre') signals.push({ label: 'Arrival pace vs plan', value: r.show_pace, text: `${N(r.attended)} attended vs ${N(r.expected_attendees_to_date)} expected by now (${pct(r.show_pace)})` });
    signals.push({ label: 'Confirmation rate', value: r.confirm_rate, text: `${N(r.confirmed)} of ${N(r.registrations)} registrants confirmed their pass (${pct(r.confirm_rate)})` });
    signals.push({ label: 'Projected cost per attendee', value: projCpa, text: projCpa == null ? 'n/a' : `₹${N(projCpa)} projected vs ₹${N(planCpa || 0)} planned` });
    let verdict = 'hold';
    const stalled = r.status === 'active' && ((r.overdue_tasks > 0 && r.reg_pace != null && r.reg_pace < th.change_reg_pace) ||
      (r.last_entry && daysBetween(r.last_entry, ctx.asOf) > th.stalled_days));
    if (r.status === 'stopped' || r.status === 'completed') { verdict = 'none'; reasons.push(`Campaign is ${r.status}.`); }
    else if (r.target_registrations <= 0) { verdict = 'hold'; reasons.push('No registration target set, so pace cannot be judged.'); }
    else if (live >= 21 && r.reg_pace != null && r.reg_pace < th.stop_reg_pace && projCpa != null && planCpa && projCpa > th.stop_cpa_multiple * planCpa) {
      verdict = 'stop'; reasons.push(`Registrations at ${pct(r.reg_pace)} of plan after ${live} days and projected cost per attendee is more than ${th.stop_cpa_multiple}x plan.`);
    } else if (ctx.phase !== 'pre' && r.expected_attendees_to_date >= 50 && r.show_pace < th.change_show_pace) {
      verdict = 'change'; reasons.push(`Arrivals are ${pct(r.show_pace)} of what the plan expected by now (threshold ${pct(th.change_show_pace)}): registrations are not turning into attendance.`);
    } else if (r.reg_pace != null && r.reg_pace < th.change_reg_pace) {
      verdict = 'change'; reasons.push(`Registration pace ${pct(r.reg_pace)} is below the ${pct(th.change_reg_pace)} change line.`);
    } else if (r.reg_pace != null && r.reg_pace >= th.scale_reg_pace && (ctx.phase === 'pre' || r.show_pace == null || r.show_pace >= 0.95) && (projCpa == null || !planCpa || projCpa <= planCpa * 1.1)) {
      verdict = 'scale'; reasons.push(`Registration pace ${pct(r.reg_pace)} is above the ${pct(th.scale_reg_pace)} scale line, arrivals are on plan and cost per attendee is within 10% of plan.`);
    } else reasons.push('Within plan bands on pace, arrivals and cost.');
    if (stalled) reasons.push(`Stalled: ${r.overdue_tasks} overdue task(s) while pace is behind plan.`);
    return { campaign_id: r.id, code: r.code, name: r.name, type: r.type, owner_name: r.owner_name, status: r.status, verdict, accepted_decision: r.decision, stalled, days_live: live, reasons, signals,
      forecast_attendees: f?.forecast, target_attendees: r.target_attendees };
  });
}

// ---------- ORIGINAL dataset (CampusFest 2025): funnel as of any date, with the dedup and eligibility rules applied ----------
export function historical(asOfDate) {
  const ev = get('SELECT * FROM hist_event');
  const d = asOfDate || ev.history_end.slice(0, 10);
  const ts = d + ' 23:59:59';
  const daily = all(`SELECT campaign_id, campaign_name, SUM(impressions) impressions, SUM(clicks) clicks, SUM(reported_reach) reported_reach,
      SUM(landing_page_sessions) sessions, SUM(registration_starts) registration_starts, SUM(marketing_spend_inr) spend
    FROM v_hist_campaign_daily WHERE activity_date <= ? GROUP BY campaign_id`, d);
  const regs = all(`SELECT r.campaign_id, COUNT(DISTINCT r.person_id) n FROM hist_registrations r JOIN hist_people p ON p.person_id = r.person_id
    WHERE p.person_type = 'external' AND r.registered_at <= ? GROUP BY r.campaign_id`, ts);
  const status = all(`WITH latest AS (SELECT h.registration_id, h.person_id, h.campaign_id, h.status,
        ROW_NUMBER() OVER (PARTITION BY h.registration_id ORDER BY h.effective_at DESC, h.history_id DESC) rn
      FROM v_hist_registration_history h WHERE h.effective_at <= ?)
    SELECT l.campaign_id, l.status, COUNT(*) n FROM latest l JOIN hist_people p ON p.person_id = l.person_id
    WHERE l.rn = 1 AND p.person_type = 'external' GROUP BY l.campaign_id, l.status`, ts);
  const att = all(`SELECT COALESCE(r.campaign_id, '(walk-in)') campaign_id, COUNT(DISTINCT v.person_id) n FROM v_hist_verified_external_visits v
    LEFT JOIN hist_registrations r ON r.person_id = v.person_id WHERE v.occurred_at <= ? GROUP BY 1`, ts);
  const m = (list, id) => list.find(x => x.campaign_id === id)?.n || 0;
  const rows = daily.map(c => {
    const R = m(regs, c.campaign_id), A = m(att, c.campaign_id);
    const conf = status.find(s => s.campaign_id === c.campaign_id && s.status === 'confirmed')?.n || 0;
    return { ...c, registrations: R, confirmed: conf, attended: A, session_to_reg: div(R, c.sessions), confirm_rate: div(conf, R), show_rate: div(A, R), cpr: div(c.spend, R), cpa: div(c.spend, A) };
  });
  const walkins = m(att, '(walk-in)');
  const target = get('SELECT * FROM hist_targets WHERE effective_at <= ? ORDER BY effective_at DESC LIMIT 1', ts) || null;
  const T = k => sum(rows, k);
  const statusTotals = {}; for (const s of status) statusTotals[s.status] = (statusTotals[s.status] || 0) + s.n;
  const dq = {
    duplicate_daily_rows: get('SELECT COUNT(*) - COUNT(DISTINCT activity_id) n FROM hist_campaign_daily').n,
    duplicate_history_rows: get('SELECT COUNT(*) - COUNT(DISTINCT history_id) n FROM hist_registration_history').n,
    duplicate_checkin_rows: get('SELECT COUNT(*) - COUNT(DISTINCT event_id) n FROM hist_checkins').n,
    non_external_people: get("SELECT COUNT(*) n FROM hist_people WHERE person_type != 'external'").n,
    unverified_or_denied_checkins: get("SELECT COUNT(*) n FROM v_hist_checkins WHERE NOT (result = 'admitted' AND verification = 'verified')").n,
  };
  return { event: ev, as_of: d, target, campaigns: rows.sort((a, b) => b.attended - a.attended),
    totals: { reported_reach_summed: T('reported_reach'), impressions: T('impressions'), clicks: T('clicks'), sessions: T('sessions'), registration_starts: T('registration_starts'),
      spend: T('spend'), registrations: T('registrations'), confirmed: T('confirmed'), attended_registered: T('attended'), walk_ins: walkins,
      unique_external_visitors: T('attended') + walkins, show_rate: div(T('attended'), T('registrations')), confirm_rate: div(T('confirmed'), T('registrations')),
      cpr: div(T('spend'), T('registrations')), cpa_registered: div(T('spend'), T('attended')), cpa_all_visitors: div(T('spend'), T('attended') + walkins) },
    status_totals: statusTotals, data_quality: dq,
    rules: ['Deduplicated on activity_id, history_id and check-in event_id (import retries).', 'External people only; internal, staff and test identities excluded.',
      'Attendance = distinct external people with at least one admitted + verified check-in.', 'Registration status = latest version effective on or before the selected date.',
      'Summed reported reach is not unique people; it is shown only as a volume indicator.'] };
}

export function provenance() {
  const perf = all('SELECT data_source, COUNT(*) n FROM performance GROUP BY data_source');
  return {
    original: { label: 'Original historical data — CampusFest 2025 (read-only)', tables: all("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'hist_%' AND name NOT LIKE '%_dedup' ORDER BY name").map(t => ({ name: t.name, rows: get(`SELECT COUNT(*) n FROM ${t.name}`).n })) },
    performance: perf, campaigns: all('SELECT data_source, COUNT(*) n FROM campaigns GROUP BY data_source'), tasks: all('SELECT origin, COUNT(*) n FROM tasks GROUP BY origin'),
  };
}
