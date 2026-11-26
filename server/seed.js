// Seeds the database: (1) the ORIGINAL CampusFest 2025 attendee dataset, loaded untouched into hist_* tables,
// (2) a SIMULATED live campaign state for OORU '27 as of the end of Day 1. Deterministic (seeded PRNG).
import fs from 'node:fs';
import path from 'node:path';
import { db, ROOT, SCHEMA, APP_TABLES, run, get, all, setSetting, nowIso, tx } from './db.js';
import { FEST, TEAM, SEGMENTS, COLLEGES, CAMPAIGNS, planTotals } from './plan.js';

const ORIGINAL_DIR = path.join(ROOT, 'data', 'original');
const HIST_FILES = ['readme', 'field_guide', 'event', 'targets', 'campaigns', 'campaign_daily', 'people', 'lead_interactions',
  'registrations', 'registration_history', 'checkins'];
const NUMERIC = new Set(['identified_external_people_goal', 'registration_goal', 'unique_external_visitors_goal', 'marketing_budget_inr',
  'impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts', 'marketing_spend_inr']);

export function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (ch !== '\r') cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.length > 1 || r[0] !== '');
}

const normTs = v => (/^\d{4}-\d{2}-\d{2}T/.test(v) ? v.slice(0, 19).replace('T', ' ') : v);

export function loadHistorical() {
  for (const name of HIST_FILES) {
    const file = path.join(ORIGINAL_DIR, `${name}.csv`);
    if (!fs.existsSync(file)) throw new Error(`Original dataset file missing: ${file}`);
    const rows = parseCsv(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
    const head = rows[0];
    db.exec(`DROP TABLE IF EXISTS hist_${name}`);
    db.exec(`CREATE TABLE hist_${name} (${head.map(h => `"${h}" ${NUMERIC.has(h) ? 'INTEGER' : 'TEXT'}`).join(', ')})`);
    const ins = db.prepare(`INSERT INTO hist_${name} VALUES (${head.map(() => '?').join(',')})`);
    for (const r of rows.slice(1)) {
      ins.run(...head.map((h, i) => {
        const v = r[i] ?? '';
        if (v === '') return null;
        return NUMERIC.has(h) ? Number(v) : normTs(v);
      }));
    }
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_hrh_reg ON hist_registration_history(registration_id);
    CREATE INDEX IF NOT EXISTS idx_hchk_person ON hist_checkins(person_id);
    CREATE INDEX IF NOT EXISTS idx_hreg_person ON hist_registrations(person_id);
    CREATE INDEX IF NOT EXISTS idx_hli_person ON hist_lead_interactions(person_id);
  `);
  indexHistorical();
}

// Lookup indexes, de-duplicated copies and views for the original dataset. The raw hist_* tables stay exactly as supplied;
// the *_dedup tables hold one row per source ID (import retries removed) so the views over them answer in milliseconds.
// Without this the benchmark took ~25 seconds. Safe to run on every start.
export function indexHistorical() {
  db.exec(`
    DROP INDEX IF EXISTS idx_hpeople_type;
    CREATE INDEX IF NOT EXISTS idx_hpeople_id ON hist_people(person_id);
    CREATE INDEX IF NOT EXISTS idx_hreg_id ON hist_registrations(registration_id);
    DROP VIEW IF EXISTS v_hist_campaign_daily; DROP VIEW IF EXISTS v_hist_registration_history; DROP VIEW IF EXISTS v_hist_checkins;
    DROP VIEW IF EXISTS v_hist_registration_latest; DROP VIEW IF EXISTS v_hist_verified_external_visits;
    DROP TABLE IF EXISTS hist_campaign_daily_dedup; DROP TABLE IF EXISTS hist_registration_history_dedup; DROP TABLE IF EXISTS hist_checkins_dedup;
    CREATE TABLE hist_campaign_daily_dedup AS SELECT * FROM hist_campaign_daily WHERE rowid IN (SELECT MIN(rowid) FROM hist_campaign_daily GROUP BY activity_id);
    CREATE TABLE hist_registration_history_dedup AS SELECT * FROM hist_registration_history WHERE rowid IN (SELECT MIN(rowid) FROM hist_registration_history GROUP BY history_id);
    CREATE TABLE hist_checkins_dedup AS SELECT * FROM hist_checkins WHERE rowid IN (SELECT MIN(rowid) FROM hist_checkins GROUP BY event_id);
    CREATE INDEX idx_hrhd_reg ON hist_registration_history_dedup(registration_id, effective_at);
    CREATE INDEX idx_hchkd_person ON hist_checkins_dedup(person_id);
    CREATE INDEX idx_hchkd_time ON hist_checkins_dedup(occurred_at);
    CREATE VIEW v_hist_campaign_daily AS SELECT * FROM hist_campaign_daily_dedup;
    CREATE VIEW v_hist_registration_history AS SELECT * FROM hist_registration_history_dedup;
    CREATE VIEW v_hist_checkins AS SELECT * FROM hist_checkins_dedup;
    CREATE VIEW v_hist_registration_latest AS SELECT h.* FROM hist_registration_history_dedup h
      WHERE h.history_id = (SELECT h2.history_id FROM hist_registration_history_dedup h2 WHERE h2.registration_id = h.registration_id
                            ORDER BY h2.effective_at DESC, h2.history_id DESC LIMIT 1);
    CREATE VIEW v_hist_verified_external_visits AS SELECT c.* FROM hist_checkins_dedup c
      WHERE c.result = 'admitted' AND c.verification = 'verified'
        AND c.person_id IN (SELECT person_id FROM hist_people WHERE person_type = 'external');
  `);
}

// ---------- simulation helpers ----------
function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export const dateRange = (a, b) => { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; };
const dow = d => new Date(d + 'T00:00:00Z').getUTCDay();
const binom = (rng, n, p) => { let k = 0; for (let i = 0; i < n; i++) if (rng() < p) k++; return k; };

const SIM = {
  LEAGUE: { reg: 1.08, conf: 0.92, sess: 0.30, reach: 1.05, d1: 1.02 },
  RELAY: { reg: 1.06, conf: 0.74, sess: 0.16, reach: 1.08, d1: 1 },
  HEAD: { reg: 1.07, conf: 0.72, sess: 0.11, reach: 1.12, d1: 0.9 },
  CARN: { reg: 0.88, conf: 0.80, sess: 0.12, reach: 0.9, d1: 0.97 },
  PRIZE: { reg: 0.76, conf: 0.90, sess: 0.25, reach: 0.8, d1: 1.0 },
  BASE: { reg: 0.96, conf: 0.90, sess: 0.35, reach: 0.98, d1: 1.0 },
};
const RELAY_ZONE = { South: { conf: 1.14, d1: 0.97 }, Central: { conf: 1.1, d1: 0.92 }, West: { conf: 1.0, d1: 0.8 }, East: { conf: 0.8, d1: 0.33 }, North: { conf: 0.76, d1: 0.28 } };
const SPIKES = {
  LEAGUE: { '2027-01-07': 2, '2027-01-08': 2.4, '2027-01-09': 2.8, '2027-01-10': 3, '2027-01-16': 2.2, '2027-01-17': 2.2, '2027-01-23': 2.2, '2027-01-24': 2.2, '2027-01-30': 2.2, '2027-01-31': 2.2, '2027-02-06': 2.2, '2027-02-07': 2.2 },
  HEAD: { '2027-01-11': 2.5, '2027-01-12': 2.2, '2027-01-13': 1.8, '2027-01-25': 5, '2027-01-26': 3.6, '2027-01-27': 2.6, '2027-01-28': 1.9, '2027-02-22': 1.6, '2027-02-23': 1.7, '2027-02-24': 1.8, '2027-02-25': 2 },
  RELAY: { '2027-01-25': 1.6, '2027-01-26': 1.8, '2027-01-27': 1.6, '2027-01-28': 1.4 },
  PRIZE: { '2026-12-21': 2.2, '2026-12-22': 1.8, '2027-02-04': 1.8, '2027-02-05': 2.2 },
  CARN: { '2027-02-08': 2.6, '2027-02-09': 2, '2027-02-10': 1.5 },
  BASE: { '2027-01-25': 2.4, '2027-01-26': 2, '2027-02-22': 1.6, '2027-02-23': 1.6, '2027-02-24': 1.8, '2027-02-25': 2 },
};
const LUMPY = {
  HEAD: { total: 2380000, lumps: { '2027-01-22': 900000, '2027-02-20': 900000, '2027-02-24': 400000 }, notes: { '2027-01-22': 'Artist advance (50%) paid after gate cleared', '2027-02-20': 'Artist balance paid', '2027-02-24': 'Arena sound, light and barricading' } },
  LEAGUE: { total: 860000, lumps: { '2027-01-16': 120000, '2027-01-23': 120000, '2027-01-30': 120000, '2027-02-06': 120000 }, notes: { '2027-01-16': 'Qualifier weekend 1 (3 hub campuses)', '2027-01-23': 'Qualifier weekend 2', '2027-01-30': 'Qualifier weekend 3', '2027-02-06': 'Qualifier weekend 4' } },
  CARN: { total: 370000, lumps: { '2027-02-15': 220000 }, notes: { '2027-02-15': 'Anchor attractions: VR arena and racing simulators' } },
  RELAY: { total: 190000, lumps: { '2026-12-20': 120000 }, notes: { '2026-12-20': 'Creator kits and referral tooling' } },
  PRIZE: { total: 60000, lumps: {}, notes: {} },
  BASE: { total: 340000, lumps: {}, notes: {} },
};

function allocate(total, weights) {
  const sum = weights.reduce((s, w) => s + w, 0) || 1;
  const raw = weights.map(w => total * w / sum), out = raw.map(Math.floor);
  let rem = total - out.reduce((s, v) => s + v, 0);
  const order = raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]);
  for (let i = 0; rem > 0 && i < order.length; i++, rem--) out[order[i][1]]++;
  return out;
}
function sampler(rng, items, weights) {
  const cum = []; let s = 0; for (const w of weights) { s += w; cum.push(s); }
  return () => { const r = rng() * s; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; } return items[lo]; };
}

export function seedSimulation() {
  const rng = mulberry(20270226);
  const ts = nowIso();
  for (const t of TEAM) run('INSERT INTO team VALUES (?,?,?)', t.id, t.name, t.role);
  for (const s of SEGMENTS) run('INSERT INTO segments VALUES (?,?,?,?,?,?)', s.id, s.name, s.description, s.addressable, s.reachable, s.basis);
  for (const c of COLLEGES) run('INSERT INTO colleges(id,name,zone,distance_km,enrolment_est,enrolment_basis,is_host,is_hub) VALUES (?,?,?,?,?,?,?,?)',
    c.id, c.name, c.zone, c.km, c.enrol, c.basis, c.host ? 1 : 0, c.hub ? 1 : 0);

  const partners = COLLEGES.filter(c => !c.host);
  const campIds = {};
  for (const c of CAMPAIGNS) {
    const b = planTotals(c), s = planTotals(c, true);
    const r = run(`INSERT INTO campaigns(code,name,type,target_audience,target_colleges,owner_id,start_date,end_date,budget,target_reach,
      target_registrations,target_attendees,stretch_registrations,stretch_attendees,stretch_budget,plan_show_rate,stretch_show_rate,
      arrive_d1,arrive_d2,arrive_d3,presence_d1,presence_d2,presence_d3,status,decision,notes,data_source,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      c.code, c.name, c.type, c.audience, c.colleges, c.owner, c.start, c.end, c.budget, c.reach, b.regs, b.att, s.regs, s.att, c.stretchBudget,
      +b.show.toFixed(4), +s.show.toFixed(4), ...c.arrive, ...c.presence, 'active', '', c.notes, 'simulated', ts, ts);
    campIds[c.code] = Number(r.lastInsertRowid);
  }

  // creators: 6 per partner campus
  const creators = {};
  const bands = ['1-3k', '3-10k', '10-25k'];
  let n = 0;
  for (const col of partners) {
    creators[col.id] = [];
    const w = [0.34, 0.24, 0.16, 0.12, 0.09, 0.05].sort(() => rng() - 0.5);
    for (let i = 0; i < 6; i++) {
      n++;
      const id = `CR${String(n).padStart(3, '0')}`;
      const inactive = rng() < 0.04;
      run('INSERT INTO creators VALUES (?,?,?,?,?,?,?)', id, `creator_${col.id.toLowerCase()}_${i + 1}`, col.id, campIds.RELAY,
        `OORU-${col.id}-${i + 1}`, bands[Math.min(2, Math.floor(rng() * 3.2))], inactive ? 'inactive' : 'active');
      creators[col.id].push({ id, w: inactive ? 0.005 : w[i] });
    }
  }

  const insPerf = db.prepare(`INSERT INTO performance(date,campaign_id,college_id,segment_id,creator_id,reach,visits,registrations,confirmed,cancelled,attended,footfall,spend,data_source,note,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'simulated',?,?)`);
  const D1 = FEST.days[0].date, lastPre = addDays(D1, -1);

  for (const c of CAMPAIGNS) {
    const cid = campIds[c.code], sim = SIM[c.code];
    const days = dateRange(c.start, lastPre);
    const weights = days.map((d, i) => {
      const prog = days.length > 1 ? i / (days.length - 1) : 1;
      let w = 0.5 + 1.8 * Math.pow(prog, 1.6);
      if (dow(d) === 0 || dow(d) === 6) w *= 1.15;
      w *= (SPIKES[c.code][d] || 1) * (0.78 + rng() * 0.44);
      return w;
    });
    const colW = partners.map(col => Math.pow(col.enrol, 0.55) * (c.code === 'RELAY' ? 1 : 1 / (1 + col.km / 18)) * (c.code === 'LEAGUE' && col.hub ? 1.5 : 1) * (0.65 + rng() * 0.8));
    const pickCollege = sampler(rng, partners, colW);
    const cohort = new Map(); // key -> {college, segment, creator, regs}
    const dailyRegs = days.map(() => 0);

    for (const [seg, , baseRegs, show] of c.mix) {
      if (c.code === 'BASE' && seg === 'GEN') continue; // on-spot: fest days only
      const total = Math.round(baseRegs * sim.reg * (seg === 'CRE' ? 0.967 / sim.reg : 1));
      const perDay = allocate(total, seg === 'CRE' ? days.map((_, i) => (i < 21 ? 1 : 0.02)) : weights);
      days.forEach((d, di) => {
        const rows = new Map();
        for (let k = 0; k < perDay[di]; k++) {
          let college = null, creator = null;
          if (seg === 'HOST') college = 'HOST';
          else if (seg !== 'GEN') {
            const col = pickCollege(); college = col.id;
            if (c.code === 'RELAY') {
              const list = creators[col.id]; let r = rng() * list.reduce((s, x) => s + x.w, 0);
              creator = list[list.length - 1].id;
              for (const x of list) { r -= x.w; if (r <= 0) { creator = x.id; break; } }
            }
          }
          const key = `${college}|${seg}|${creator}`;
          rows.set(key, (rows.get(key) || 0) + 1);
        }
        for (const [key, regs] of rows) {
          const [college, , creator] = key.split('|').map(v => (v === 'null' ? null : v));
          const zone = college ? COLLEGES.find(x => x.id === college).zone : null;
          const confP = Math.min(0.97, sim.conf * (c.code === 'RELAY' && zone ? RELAY_ZONE[zone].conf : 1) * (seg === 'COMP' || seg === 'CRE' ? 1.05 : 1));
          const confirmed = binom(rng, regs, confP), cancelled = binom(rng, regs - confirmed, 0.14);
          insPerf.run(d, cid, college, seg, creator, 0, 0, regs, confirmed, cancelled, 0, 0, 0, '', ts);
          dailyRegs[di] += regs;
          const co = cohort.get(key) || { college, seg, creator, zone, regs: 0, show };
          co.regs += regs; cohort.set(key, co);
        }
      });
    }

    // campaign-level daily marketing rows: reach, landing visits, spend
    const lump = LUMPY[c.code];
    const lumpSum = Object.values(lump.lumps).reduce((s, v) => s + v, 0);
    const spread = allocate(lump.total - lumpSum, weights.map(w => Math.sqrt(w)));
    const reachPerDay = allocate(Math.round(c.reach * sim.reach * 0.97), weights);
    days.forEach((d, di) => {
      const visits = Math.round(dailyRegs[di] / sim.sess * (0.9 + rng() * 0.2));
      insPerf.run(d, cid, null, null, null, reachPerDay[di], visits, 0, 0, 0, 0, 0, spread[di], '', ts);
      if (lump.lumps[d]) insPerf.run(d, cid, null, null, null, 0, 0, 0, 0, 0, 0, 0, lump.lumps[d], lump.notes[d] || '', ts);
    });

    // Day 1 (fest opens): first-time attendees and footfall by cohort
    for (const co of cohort.values()) {
      const f = c.code === 'RELAY' && co.zone ? RELAY_ZONE[co.zone].d1 : sim.d1;
      const att = binom(rng, co.regs, Math.min(0.98, co.show * c.arrive[0] * f));
      if (att > 0) insPerf.run(D1, cid, co.college, co.seg, co.creator, 0, 0, 0, 0, 0, att, att, 0, 'Day 1 gate scans (verified admissions)', ts);
    }
    insPerf.run(D1, cid, null, null, null, Math.round(c.reach * 0.03), Math.round(c.reach * 0.004), 0, 0, 0, 0, 0, 0, '', ts);
    if (c.code === 'BASE') insPerf.run(D1, cid, null, 'GEN', null, 0, 0, 182, 182, 0, 182, 182, 0, 'On-spot registrations at the gate, Day 1', ts);
  }

  const comp = db.prepare('INSERT INTO competitions(campaign_id,name,art_form,prize_inr,entries,participants,colleges_represented,supporter_regs,status) VALUES (?,?,?,?,?,?,?,?,?)');
  [['Nritya — classical dance (incl. Bharatanatyam)', 'Classical dance', 40000, 96, 168, 27, 610, 'finals at fest'],
   ['Street & contemporary dance crews', 'Contemporary dance', 50000, 142, 852, 34, 1120, 'finals at fest'],
   ['Beatbox battle', 'Beatboxing', 25000, 88, 88, 24, 290, 'finals at fest'],
   ['Rap battle', 'Rap', 25000, 121, 121, 29, 420, 'finals at fest'],
   ['Open mic — stand-up comedy', 'Stand-up comedy', 25000, 104, 104, 26, 380, 'finals at fest'],
   ['Campus bands', 'Band', 50000, 63, 302, 22, 640, 'finals at fest'],
   ['Solo & duet singing', 'Singing', 30000, 187, 231, 36, 470, 'finals at fest'],
   ['Theatre & mime', 'Theatre', 25000, 41, 226, 17, 180, 'finals at fest'],
  ].forEach(r => comp.run(campIds.LEAGUE, ...r));
  [['Battle of Bands Open', 'Band', 300000, 38, 186, 19, 410, 'entries closed'],
   ['Street Dance Crew Championship', 'Contemporary dance', 300000, 52, 348, 23, 505, 'entries closed'],
   ['Cypher: rap x beatbox', 'Rap / Beatboxing', 200000, 31, 46, 14, 96, 'entries low'],
  ].forEach(r => comp.run(campIds.PRIZE, ...r));

  const exp = db.prepare('INSERT INTO experiences(campaign_id,name,kind,cost_inr,funded_by,interest_regs,zone_visits,repeat_visitors,avg_dwell_min) VALUES (?,?,?,?,?,?,?,?,?)');
  [['VR arena', 'VR', 120000, 'festival', 412, 1630, 290, 14], ['Racing simulators', 'Simulator', 100000, 'festival', 365, 1410, 345, 11],
   ['Retro gaming arcade', 'Gaming', 40000, 'vendor', 301, 1980, 520, 22], ['Food street (24 stalls)', 'Food', 60000, 'vendor', 548, 5240, 1870, 31],
   ['Tech installations walk', 'Technology', 30000, 'brand', 96, 870, 60, 8], ['Mini-games alley', 'Games', 25000, 'festival', 143, 2210, 610, 16],
   ['Brand experience zones (5)', 'Brand zone', 0, 'brand', 62, 1340, 110, 6], ['Chill lawn & open jam', 'Recreation', 25000, 'festival', 118, 1760, 430, 27],
  ].forEach(r => exp.run(campIds.CARN, ...r));

  const poll = db.prepare('INSERT INTO artist_poll(option_label,genre,tier,est_fee_inr,votes,voters_registered,selected) VALUES (?,?,?,?,?,?,?)');
  [['Option A — national playback star', 'Bollywood pop', 'Tier A', 4500000, 6120, 1310, 0],
   ['Option B — indie-pop singer-songwriter', 'Indie pop', 'Tier B', 1800000, 5480, 1640, 1],
   ['Option C — hip-hop duo', 'Hip-hop', 'Tier B', 1600000, 3910, 1050, 0],
   ['Option D — Kannada rock band', 'Regional rock', 'Tier C', 800000, 2260, 720, 0],
   ['Option E — EDM producer / DJ', 'Electronic', 'Tier C', 700000, 1540, 390, 0],
  ].forEach(r => poll.run(...r));

  const task = db.prepare('INSERT INTO tasks(title,description,campaign_id,owner_id,due_date,status,priority,next_action,notes,origin,created_at,updated_at,completed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const T = (title, code, owner, due, status, priority, next, desc = '') => task.run(title, desc, campIds[code], owner, due, status, priority, next, '', 'simulated', ts, ts, status === 'done' ? due + 'T18:00:00.000Z' : null);
  T('Send Day 2 pass reminder to all confirmed registrants', 'BASE', 'T07', '2027-02-26', 'in_progress', 'high', 'Schedule WhatsApp broadcast for 8 pm');
  T('Reconcile Day 1 gate scans against registrations', 'BASE', 'T07', '2027-02-27', 'todo', 'high', 'Export scanner log and match to pass IDs');
  T('File finale-night crowd plan with police (capacity NOC)', 'BASE', 'T07', '2027-02-12', 'done', 'high', '');
  T('Brief gate volunteers on scanner fallback', 'BASE', 'T07', '2027-02-25', 'done', 'medium', '');
  T('Confirm stage and sound-check schedule with artist team', 'HEAD', 'T03', '2027-02-27', 'todo', 'high', 'Call tour manager');
  T('Close artist balance payment', 'HEAD', 'T03', '2027-02-20', 'done', 'high', '');
  T('Publish League finals running order', 'LEAGUE', 'T02', '2027-02-26', 'done', 'medium', '');
  T('Send finals highlight brief to League creators', 'LEAGUE', 'T02', '2027-02-27', 'todo', 'medium', 'Share shot list with 12 hub creators');
  T('Pay creator kit vendor balance', 'RELAY', 'T06', '2027-02-20', 'todo', 'medium', 'Raise payment request');
  T('Verify creator bounties against Day 1 scans', 'RELAY', 'T06', '2027-02-28', 'todo', 'medium', 'Pull verified attendees per referral code');
  T('Decide on the 3L prize unlock tier', 'PRIZE', 'T05', '2027-02-10', 'blocked', 'high', 'Needs entry count sign-off from Growth Lead', 'Unlock only if entries reach 150 across the three championships.');
  T('Shortlist cypher judges', 'PRIZE', 'T05', '2027-02-18', 'in_progress', 'medium', 'Two of three confirmed');
  T('Share carnival zone map on host-campus channels', 'CARN', 'T04', '2027-02-22', 'done', 'low', '');
  T('Collect Day 1 zone scan counts from vendors', 'CARN', 'T04', '2027-02-26', 'todo', 'medium', 'Ping zone captains before close');

  setSetting('fest', { name: FEST.name, tagline: FEST.tagline, city: FEST.city, author: FEST.author, launch: FEST.launch, start: FEST.start, end: FEST.end });
  setSetting('as_of', FEST.demoAsOf);
  setSetting('capacity', FEST.days.map(d => ({ date: d.date, label: d.label, short: d.short, cap: d.cap })));
  setSetting('reach_dedup_factor', 0.77);
  setSetting('thresholds', { scale_reg_pace: 1.05, change_reg_pace: 0.85, stop_reg_pace: 0.5, change_show_pace: 0.8, stop_cpa_multiple: 3, stalled_days: 7 });
  setSetting('scenarios', {
    base: { label: 'Base case', carry_over: 0.7, no_show_delta_pp: 0, rate_set: 'plan', campaigns: {} },
    stretch: { label: 'Stretch case', carry_over: 0.3, no_show_delta_pp: -3, rate_set: 'stretch', campaigns: {} },
  });
  setSetting('seeded_at', ts);
}

export function resetApp() {
  tx(() => {
    for (const t of APP_TABLES) db.exec(`DROP TABLE IF EXISTS ${t}`);
    db.exec(SCHEMA);
    seedSimulation();
  });
}

export function ensureSeeded() {
  db.exec(SCHEMA);
  const hasHist = get("SELECT name FROM sqlite_master WHERE type='table' AND name='hist_checkins'");
  if (!hasHist) tx(() => loadHistorical()); else indexHistorical();
  const hasCampaigns = get('SELECT COUNT(*) AS n FROM campaigns').n;
  if (!hasCampaigns && !get("SELECT value FROM settings WHERE key='seeded_at'")) tx(() => seedSimulation());
  return { hist: all('SELECT COUNT(*) AS n FROM hist_registrations')[0].n, perf: get('SELECT COUNT(*) AS n FROM performance').n };
}
