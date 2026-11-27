// End-to-end check against a running server: node server/selftest.js [--chat]
// Verifies analytics reconcile with the original dataset, changes persist, and (optionally) the AI workflow.
const BASE = process.env.BASE_URL || 'http://localhost:8787';
const call = async (path, method = 'GET', body) => {
  const r = await fetch(BASE + '/api' + path, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json(); if (!r.ok) throw new Error(`${method} ${path}: ${j.error}`); return j;
};
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

const h = await call('/historical');
check('Original data: 2,800 external registrations', h.totals.registrations === 2800, String(h.totals.registrations));
check('Original data: 2,050 unique external verified visitors', h.totals.unique_external_visitors === 2050, String(h.totals.unique_external_visitors));
check('Original data: spend Rs 2,74,000 after dedup', h.totals.spend === 274000, String(h.totals.spend));
const early = await call('/historical?as_of=2025-03-01');
check('Original data: no attendance leaks into a pre-event snapshot', early.totals.unique_external_visitors === 0 && early.totals.registrations < 2800, `regs ${early.totals.registrations}`);

let s = await call('/state');
const sumC = k => s.campaigns.reduce((t, c) => t + c[k], 0);
check('Overview registrations = sum of campaigns', s.overview.registrations === sumC('registrations'));
check('Overview attendees = sum of colleges/segments', s.overview.attended === s.breakdowns.segment.reduce((t, r) => t + r.attended, 0));
check('Forecast never exceeds venue capacity', s.forecast.stretch.days.every(d => d.footfall <= d.cap));

// ---------- independent recalculation: recompute each displayed metric straight from the database ----------
{
  const { DatabaseSync } = await import('node:sqlite');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const db = new DatabaseSync(path.join(process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data'), 'growth-center.db'), { readOnly: true });
  const asOf = s.settings.as_of, fest = s.settings.fest, caps = s.settings.capacity;
  const near = (a, b, tol = 1e-6) => (a == null && b == null) || Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
  const daysDone = caps.filter(d => d.date <= asOf).length;
  const sc = s.settings.scenarios.base;
  const rows = db.prepare(`SELECT campaign_id id, SUM(reach) reach, SUM(visits) visits, SUM(registrations) regs, SUM(confirmed) conf, SUM(attended) att, SUM(footfall) foot, SUM(spend) spend,
      SUM(CASE WHEN date >= ? THEN registrations ELSE 0 END) regs_fest FROM performance WHERE date <= ? GROUP BY campaign_id`).all(fest.start, asOf);
  const bad = [];
  let fcTotal = 0;
  for (const c of s.campaigns) {
    const r = rows.find(x => x.id === c.id) || { reach: 0, visits: 0, regs: 0, conf: 0, att: 0, foot: 0, spend: 0, regs_fest: 0 };
    const arrive = [c.arrive_d1, c.arrive_d2, c.arrive_d3].slice(0, daysDone).reduce((t, v) => t + v, 0);
    const due = r.regs * c.plan_show_rate * arrive;
    const exp = { registrations: r.regs, attended: r.att, spend: r.spend, reach: r.reach, confirmed: r.conf,
      cpr: r.regs ? r.spend / r.regs : null, cpa: r.att ? r.spend / r.att : null, confirm_rate: r.regs ? r.conf / r.regs : null,
      att_conv: r.regs ? r.att / r.regs : null, reg_conv: r.reach ? r.regs / r.reach : null, budget_used: c.budget ? r.spend / c.budget : null,
      show_pace: due >= 1 ? r.att / due : null, expected_attendees_to_date: Math.round(due), plan_cpa: c.target_attendees ? c.budget / c.target_attendees : null };
    for (const [k, v] of Object.entries(exp)) if (!near(c[k], v)) bad.push(`${c.name}.${k}: app ${c[k]} vs recomputed ${v}`);
    // forecast, festival-in-progress formula, with no user overrides
    if (s.overview.phase === 'live' && !(sc.campaigns || {})[c.id]) {
      const show = Math.max(0, Math.min(1, c.plan_show_rate - (sc.no_show_delta_pp || 0) / 100));
      const extra = Math.round(r.regs_fest / Math.max(1, daysDone) * (caps.length - daysDone));
      const dueNow = r.regs * show * arrive;
      const pace = dueNow >= 30 ? Math.max(0.3, Math.min(1.3, r.att / dueNow)) : 1;
      const fc = Math.round(r.att + (r.regs * show * (1 - arrive) + extra * show) * (1 - sc.carry_over * (1 - pace)));
      const app = s.forecast.base.campaigns.find(x => x.id === c.id).forecast;
      if (app !== fc) bad.push(`${c.name}.forecast: app ${app} vs recomputed ${fc}`);
      fcTotal += fc;
    }
  }
  check('Every campaign metric matches an independent recalculation from the database', bad.length === 0, bad.slice(0, 4).join(' | ') || `${s.campaigns.length} campaigns x 14 metrics`);
  const T = k => rows.reduce((t, r) => t + r[k], 0);
  const o = s.overview;
  check('Overview totals match the database', o.registrations === T('regs') && o.attended === T('att') && o.spend === T('spend') && o.footfall === T('foot') && o.reach_summed === T('reach'), `regs ${T('regs')}, attended ${T('att')}, spend ${T('spend')}`);
  check('Unique reach = summed campaign reach x overlap factor', o.reach_unique_est === Math.round(T('reach') * s.settings.reach_dedup_factor), `${o.reach_unique_est}`);
  check('Cost per registration and per attendee use spend / registrations and spend / attendees', near(o.cpr, T('spend') / T('regs')) && near(o.cpa, T('spend') / T('att')), `Rs ${(T('spend') / T('regs')).toFixed(1)} and Rs ${(T('spend') / T('att')).toFixed(1)}`);
  check('Registration and attendance conversion rates', near(o.reg_conv_of_reach, T('regs') / (T('reach') * s.settings.reach_dedup_factor)) && near(o.att_conv_of_regs, T('att') / T('regs')));
  if (o.phase === 'live') {
    const demand = s.forecast.base.totals.forecast_demand;
    check('Base forecast = sum of campaign forecasts (formula recomputed)', demand === fcTotal, `${demand} vs ${fcTotal}`);
    const d1 = db.prepare('SELECT SUM(footfall) f FROM performance WHERE date = ?').get(caps[0].date).f;
    check('Day 1 check-ins on the capacity chart match the database', s.forecast.base.days[0].footfall === d1, String(d1));
    const d2 = Math.round(s.forecast.base.campaigns.reduce((t, r) => t + r.forecast * r.presence[1], 0));
    check('Day 2 forecast check-ins = sum of forecast x share present', s.forecast.base.days[1].demand === d2, String(d2));
  }
  const segSum = k => s.breakdowns.segment.reduce((t, r) => t + r[k], 0), colSum = k => s.breakdowns.college.reduce((t, r) => t + r[k], 0), zoneSum = k => s.breakdowns.zone.reduce((t, r) => t + r[k], 0);
  check('Segment, college and zone breakdowns each add up to the totals (no double counting)', segSum('registrations') === o.registrations && colSum('registrations') === o.registrations && zoneSum('registrations') === o.registrations
    && segSum('attended') === o.attended && colSum('attended') === o.attended && zoneSum('attended') === o.attended);
  const host = s.breakdowns.zone.find(z => z.key === 'Host campus'), hostCol = s.breakdowns.college.find(c => c.is_host);
  check('Host campus is reported separately from the South zone', !!host && host.registrations === hostCol.registrations, host ? `${host.registrations} registrations` : 'missing');
  const od = db.prepare("SELECT COUNT(*) n FROM tasks WHERE status != 'done' AND due_date < ?").get(asOf).n;
  check('Overdue task count matches the database', s.tasks.filter(t => t.overdue).length === od, String(od));
  const planTotal = s.campaigns.reduce((t, c) => t + c.target_attendees, 0);
  check('Campaign targets add up to the plan total on the slides', o.phase !== 'live' || planTotal === 18713 || s.provenance.campaigns.some(x => x.data_source === 'user'), String(planTotal));
  const origRows = s.provenance.original.tables.reduce((t, x) => t + x.rows, 0);
  check('Original dataset provenance reports 11 tables and 28,063 rows', s.provenance.original.tables.length === 11 && origRows === 28063, `${s.provenance.original.tables.length} tables, ${origRows} rows`);
  db.close();
}

const relay = s.campaigns.find(c => c.code === 'RELAY');
const before = { att: s.overview.attended, fc: s.forecast.base.totals.forecast_unique };
const p = await call('/performance', 'POST', { date: s.settings.as_of, campaign_id: relay.id, attended: 250, note: 'selftest' });
check('Logging attendance updates the dashboard', p.state.overview.attended === before.att + 250, `${before.att} -> ${p.state.overview.attended}`);
check('...and the forecast', p.state.forecast.base.totals.forecast_unique !== before.fc, `${before.fc} -> ${p.state.forecast.base.totals.forecast_unique}`);
s = await call('/state');
check('Change persisted (re-read from the database)', s.overview.attended === before.att + 250);
await call(`/performance/${p.id}`, 'DELETE');
const t = await call('/tasks', 'POST', { title: 'selftest task', owner_id: 'T01', due_date: '2027-02-20' });
check('Task created and flagged overdue against the as-of date', t.state.tasks.find(x => x.id === t.id)?.overdue === true);
await call(`/tasks/${t.id}`, 'DELETE');
const c = await call('/campaigns', 'POST', { name: 'selftest campaign', target_registrations: 100, target_attendees: 60 });
check('Campaign created with plan show rate from targets', Math.abs(c.state.campaigns.find(x => x.id === c.id).plan_show_rate - 0.6) < 1e-9);
await call(`/campaigns/${c.id}`, 'DELETE');
s = await call('/state');
check('Clean-up restored the starting totals', s.overview.attended === before.att);

if (process.argv.includes('--chat')) {
  const ask = async q => { const r = await call('/chat', 'POST', { message: q }); console.log(`\nQ: ${q}\n[${r.message.meta.mode}${r.message.meta.model ? ' ' + r.message.meta.model : ''}; tools: ${r.message.meta.trace.map(x => x.tool).join(', ') || 'none'}]\n${r.message.content}`); return r.message; };
  const a = await ask('Campus Creator Relay registrations look strong. Is it actually converting into attendance? Diagnose it and propose a task for the owner.');
  check('Analyst used live tools', a.meta.trace.length > 0);
  check('Analyst proposed a task (not yet created)', a.proposals.length > 0 && a.proposals[0].status === 'proposed');
  if (a.proposals[0]) {
    const r = await call(`/actions/${a.proposals[0].id}/confirm`, 'POST', {});
    check('Confirming the proposal creates the task', /Task #\d+/.test(r.result), r.result);
  }
  await ask('Which three colleges contribute most to that gap, and how far are they from the venue?');
  await ask('What was the weather on Day 1, and did it cause the no-shows?');
  await ask('In the original CampusFest 2025 data, how many unique external visitors attended, and how many check-in rows were duplicates?');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
