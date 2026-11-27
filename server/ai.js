// Embedded AI Growth Analyst. The model never sees a canned answer: it calls tools that query the live database,
// then explains what it found. If no API key is configured (or the provider fails) a rule-based analyst answers
// from the same tools, clearly labelled, so the insight-to-action workflow still works.
import { all, get, run, nowIso, getSetting } from './db.js';
import { TOOL_DEFS, execTool, diagnose, resolveCampaign } from './tools.js';
import * as A from './analytics.js';

const KEY = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
// Model chain: the first healthy model answers. A model that errors or times out is skipped for five minutes,
// so a provider-side overload on one model does not take the analyst offline.
const MODELS = () => [process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite']
  .filter(Boolean).filter((v, i, a) => a.indexOf(v) === i);
const cooling = new Map();
let lastGood = null, lastGoodAt = 0;
export const aiStatus = () => ({ provider: KEY() ? 'gemini' : 'none', model: KEY() ? (lastGood || MODELS()[0]) : null, mode: KEY() ? 'llm' : 'rule-based fallback' });

function systemPrompt() {
  const ctx = A.context();
  const team = all('SELECT id, name, role FROM team').map(t => `${t.name} (${t.id}, ${t.role})`).join('; ');
  const camps = all('SELECT id, code, name, owner_id FROM campaigns').map(c => `${c.id}=${c.name} [${c.code || 'user'}; owner ${c.owner_id}]`).join('; ');
  return `You are the AI Growth Analyst inside the ${ctx.fest.name} Growth Center, the command center a college-festival team in ${ctx.fest.city} uses to maximise ACTUAL attendance (Challenge A: attendee growth). Built by Kartik Kaushal.

Festival: ${ctx.fest.start} to ${ctx.fest.end}. App as-of date: ${ctx.asOf} (phase: ${ctx.phase}; ${ctx.festDaysDone} of ${ctx.capacity.length} festival days completed). "Today" means the as-of date. Day caps: ${ctx.capacity.map(d => `${d.short} ${d.cap}`).join(', ')}.
Team: ${team}.
Campaigns: ${camps}.

RULES
1. Ground every number in a tool result from this conversation turn. Never use general knowledge for figures and never invent a metric. Call tools before answering any data question; data changes between questions, so re-query rather than reuse old numbers.
2. Registrations are not attendance. Judge campaigns on verified attendees, arrival pace versus plan (show_pace), confirmation rate and cost per ACTUAL attendee, not on reach or registrations alone.
3. Separate three kinds of statement and label them when it matters: EVIDENCE (measured in the data), ASSUMPTION (plan show rates, arrival mix, venue caps, reach dedup factor, simulated data) and FORECAST (model output). Live-campaign rows are simulated demo data unless data_source = 'user'.
4. If the data cannot answer the question, say so plainly and name what is missing (examples: reasons for individual no-shows, weather, competitor events, ticket revenue, demographics, survey sentiment, per-person journeys, data after the as-of date). Offer the closest thing the data can show. Do not guess.
5. Recommendations must cite the numbers behind them and say what to scale, change or stop, where to move budget, which colleges to prioritise.
6. You cannot change data yourself. A proposal exists ONLY if you called propose_task or propose_campaign_update in this turn and got a proposal_id back; describing a task in text does not create a proposal. To act, call propose_task or propose_campaign_update; the user sees a card and must confirm. The confirmation card is displayed BELOW your message. Say "I have proposed" (not "created") and never claim a change was applied unless an [APP EVENT] message says so. Pick an owner from the team (default: the campaign owner) and a due date on or after the as-of date.
7. Money: budgets and spend are in rupees, and tools also give them in lakh (budget_lakh, spend_lakh; 1 lakh = 100,000). Quote amounts of a lakh or more from those fields as "Rs 2.0 lakh"; never regroup the digits of a rupee figure yourself, and never write an amount with more digits than the tool returned. Costs per person are small rupee figures: quote them rounded to the rupee.
7b. Do arithmetic with tools (run_sql or tool outputs), not in your head, and show the formula for derived metrics: cost per registration = spend / registrations; cost per actual attendee = spend / attended; registration conversion = registrations / unique reach; attendance conversion = attended / registrations.
8. Gaps versus plan: use attendee_gap, expected_by_now / expected_attendees_to_date and show_pace from the tools. During the festival do NOT compute "registrations minus attended" or "confirmed minus attended" as a gap or shortfall, because most registrants are not due until later days; for "which colleges/zones/segments drive the gap" call diagnose_campaign (or get_breakdown) and rank by attendee_gap / show_pace. Cost per attendee "to date" (cpa) is partial while the festival is running; compare projected_cpa from get_forecast with plan_cpa instead, and say which one you are quoting.
9. Whenever you propose an action, still give the diagnosis and the numbers behind it in the same answer; never reply with only \"I have proposed a task\".
10. Be concise: lead with the answer, then 2-5 bullets of evidence, then the recommended action. Use Indian number style where natural (Rs, lakh). Plain Markdown only (bold, bullets, small tables). No LaTeX or math markup: write formulas as plain text, e.g. 190000 / 936 = Rs 203.

DATA DICTIONARY (SQLite; use run_sql for anything the other tools do not cover)
Live campaign (OORU '27):
- campaigns(id, code, name, type, target_audience, target_colleges, owner_id, start_date, end_date, budget, target_reach, target_registrations, target_attendees, stretch_registrations, stretch_attendees, plan_show_rate, stretch_show_rate, arrive_d1..d3 [share of attendees first arriving each day], presence_d1..d3 [share present each day], status, decision, notes, data_source)
- performance(id, date, campaign_id, college_id, segment_id, creator_id, reach, visits, registrations, confirmed, cancelled, attended, footfall, spend, data_source ['simulated'|'user'], note). One row = one day's numbers for a campaign, optionally for a college/segment/creator. registrations = new unique registrants; attended = registrants verified at the gate for the FIRST time (unique attendees); footfall = all admissions that day (includes repeat visits); spend in INR. ALWAYS filter date <= the as-of date. Rows with NULL college/segment are campaign-level reach, visits and spend.
- colleges(id, name, zone, distance_km, enrolment_est, enrolment_basis, is_host, is_hub, priority, notes); segments(id, name, addressable_est, reachable_est, basis); creators(id, handle, college_id, ref_code, follower_band, status); team(id, name, role)
- tasks(id, title, description, campaign_id, owner_id, due_date, status ['todo'|'in_progress'|'blocked'|'done'], priority, next_action, notes, origin ['simulated'|'user'|'ai'], completed_at)
- competitions(campaign_id, name, art_form, prize_inr, entries, participants, colleges_represented, supporter_regs, status); experiences(campaign_id, name, kind, cost_inr, funded_by, interest_regs, zone_visits, repeat_visitors, avg_dwell_min); artist_poll(option_label, genre, tier, est_fee_inr, votes, voters_registered, selected)
- settings(key, value JSON): as_of, capacity, thresholds, scenarios, reach_dedup_factor
Original historical dataset, CampusFest 2025 (fictional two-day event 12-13 Apr 2025; records 15 Jan-20 Apr 2025; read-only, loaded unchanged):
- hist_event, hist_targets(effective_at, identified_external_people_goal, registration_goal, unique_external_visitors_goal, marketing_budget_inr, target_version), hist_campaigns(campaign_id, campaign_name, channel, target_audience, objective, owner_name, planned_start_at, planned_end_at)
- hist_campaign_daily(activity_id, campaign_id, campaign_name, activity_date, impressions, clicks, reported_reach, landing_page_sessions, registration_starts, marketing_spend_inr, platform)
- hist_people(person_id, person_name, person_type ['external'|'internal'|'staff'|'test'], first_seen_at, first_touch_source, first_campaign_id, first_campaign_name)
- hist_lead_interactions(interaction_id, person_id, campaign_id, occurred_at, event_type, detail)
- hist_registrations(registration_id, person_id, campaign_id, campaign_name, registered_at)
- hist_registration_history(history_id, registration_id, person_id, campaign_id, effective_at, status ['interested'|'confirmed'|'cancelled'|'waitlisted'])
- hist_checkins(event_id, person_id, registration_id, campaign_id, occurred_at, result ['admitted'|'denied'|'pending'], verification ['verified'|'unverified'], source ['scanner'|'manual'])
- hist_readme, hist_field_guide: the dataset's own guidance.
Historical rules you MUST apply: raw tables contain exact duplicate rows from import retries, so use the deduplicated views v_hist_campaign_daily, v_hist_registration_history, v_hist_checkins; v_hist_registration_latest = latest status per registration; v_hist_verified_external_visits = admitted + verified check-ins of external people. Targets count distinct EXTERNAL people only. Attendance = COUNT(DISTINCT person_id) with an admitted + verified check-in; several check-ins can belong to one person. For an as-of date D use timestamps <= 'D 23:59:59' and the latest history version effective by then; no later outcome may leak into an earlier snapshot. Summed reported_reach/impressions/clicks are anonymous event counts, not unique people, and do not prove incremental attendance. marketing_spend_inr can be negative (vendor credits). 125 external walk-ins have no registration or campaign. Timestamps are IST text 'YYYY-MM-DD HH:MM:SS'. For ANY CampusFest question about registrations, confirmations, attendance, spend or cost, with or without a date, call get_historical_benchmark first (pass as_of for a past date): it returns registrations, confirmed and attended as separate figures with the rules already applied. Registrations means all registered external people regardless of status; never report the confirmed count as registrations. Use run_sql on hist_ tables only for questions that tool does not cover.`;
}

// Hedged requests: the preferred model starts first; if it has not answered within 6 seconds the next model in the
// chain is started too, and the first success wins. A slow or overloaded model therefore costs seconds, not minutes.
async function callOne(model, body) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY() }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
  });
  if (res.ok) return { model, data: await res.json() };
  const text = await res.text();
  const err = new Error(`Gemini ${model} HTTP ${res.status}: ${text.replace(/\s+/g, ' ').slice(0, 200)}`);
  err.status = res.status;
  throw err;
}
async function callGemini(body) {
  const now = Date.now();
  let order = MODELS().filter(m => (cooling.get(m) || 0) < now);
  if (!order.length) { cooling.clear(); order = MODELS(); }
  // Stick with the last model that answered for ten minutes, then give the preferred model another chance.
  if (lastGood && Date.now() - lastGoodAt > 10 * 60 * 1000) lastGood = null;
  if (lastGood && order.includes(lastGood)) order = [lastGood, ...order.filter(m => m !== lastGood)];
  let done = false;
  const errors = [];
  const attempts = order.map((model, i) => new Promise((resolve, reject) => {
    const timer = setTimeout(async () => {
      if (done) return reject(new Error('skipped'));
      try { const r = await callOne(model, body); if (!done) { done = true; if (lastGood !== model) lastGoodAt = Date.now(); lastGood = model; } resolve(r); }
      catch (e) { if (e.status !== 400) cooling.set(model, Date.now() + 15 * 60 * 1000); if (lastGood === model) lastGood = null; errors.push(e); reject(e); }
    }, i * 6000);
    timer.unref?.();
  }));
  try { return await Promise.any(attempts); }
  catch { throw errors.find(e => e.status === 400) || errors[0] || new Error('No Gemini model answered.'); }
}

function historyContents(limit = 14) {
  const rows = all('SELECT role, content FROM chat_messages ORDER BY id DESC LIMIT ?', limit).reverse();
  const contents = [];
  for (const r of rows) {
    const role = r.role === 'assistant' ? 'model' : 'user';
    const text = r.role === 'event' ? `[APP EVENT] ${r.content}` : r.content;
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts.push({ text }); else contents.push({ role, parts: [{ text }] });
  }
  while (contents.length && contents[0].role !== 'user') contents.shift();
  return contents;
}

const summarise = (name, args, result) => {
  if (result?.error) return `error: ${result.error}`;
  if (name === 'run_sql') return `${result.row_count} row(s)`;
  if (name.startsWith('propose_')) return `proposal #${result.proposal_id} awaiting confirmation`;
  if (result?.rows) return `${result.rows.length} row(s)`;
  if (result?.campaigns) return `${result.campaigns.length} campaign(s)`;
  if (result?.tasks) return `${result.tasks.length} task(s)`;
  return 'ok';
};

export async function chat(userText) {
  const text = String(userText || '').trim().slice(0, 4000);
  if (!text) throw new Error('Empty message');
  run("INSERT INTO chat_messages(ts, role, content, meta) VALUES (?, 'user', ?, '{}')", nowIso(), text);
  let reply, trace = [], proposals = [], mode = 'llm', model = null, warning = null;
  if (!KEY()) { ({ reply, trace, proposals } = fallbackAnalyst(text)); mode = 'fallback'; warning = 'No GEMINI_API_KEY configured: answering with the built-in rule-based analyst.'; }
  else {
    try {
      const contents = historyContents();
      const body = { systemInstruction: { parts: [{ text: systemPrompt() }] }, contents, tools: [{ functionDeclarations: TOOL_DEFS }], generationConfig: { temperature: 0.2 } };
      let nudgedAction = false, nudgedNumbers = false, nudgedThin = false;
      for (let round = 0; round < 10; round++) {
        const r = await callGemini(body); model = r.model;
        const cand = r.data.candidates?.[0];
        const parts = cand?.content?.parts || [];
        const calls = parts.filter(p => p.functionCall);
        if (!calls.length) {
          reply = parts.filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
          // Guardrails, one corrective pass each. (1) The model must not claim an action it did not take.
          // (2) It must not quote figures in a turn where it queried nothing.
          const claims = /\b(i have|i've|i)\s+(also\s+)?(proposed|created|added|raised|scheduled|assigned|updated)\b/i.test(reply);
          const quotesNumbers = /\d{3,}|\d+(\.\d+)?\s?%/.test(reply.replace(/\b20\d{2}(-\d{2}-\d{2})?\b/g, ''));
          if (claims && !proposals.length && !nudgedAction) {
            nudgedAction = true;
            contents.push(cand.content);
            contents.push({ role: 'user', parts: [{ text: '[APP CHECK] Your draft says you proposed or created something, but no propose_task / propose_campaign_update call was made, so the user would see no confirmation card. Call the tool now with complete arguments. Then write your COMPLETE final answer again: the diagnosis, the evidence with numbers, the recommendation, and one line saying the proposal card is shown below your message for the user to confirm.' }] });
            continue;
          }
          if (trace.length && !nudgedThin && (reply.length < 220 || !/\d/.test(reply))) {
            nudgedThin = true;
            contents.push(cand.content);
            contents.push({ role: 'user', parts: [{ text: '[APP CHECK] Your draft is too thin to act on. Rewrite it as a complete answer: the direct answer first, then 3-5 bullets of evidence with the actual figures from the tool results (label assumptions and forecasts), then the recommended action. If you made a proposal, end with one line saying the card is shown below for confirmation.' }] });
            continue;
          }
          if (quotesNumbers && !trace.length && !nudgedNumbers) {
            nudgedNumbers = true;
            contents.push(cand.content);
            contents.push({ role: 'user', parts: [{ text: '[APP CHECK] Your draft quotes figures but you called no tool in this turn, so they are not grounded in current data. Call the relevant tool(s) now and rewrite the answer using only figures from those results. If the data cannot answer the question, say so and quote only figures you fetch now.' }] });
            continue;
          }
          if (!reply) reply = cand?.finishReason && cand.finishReason !== 'STOP' ? `The model stopped without an answer (${cand.finishReason}). Please rephrase the question.` : 'I could not produce an answer for that. Please rephrase the question.';
          break;
        }
        contents.push(cand.content);
        const responses = [];
        for (const p of calls) {
          const { name, args, id } = p.functionCall;
          let result;
          try { result = await execTool(name, args || {}); } catch (e) { result = { error: e.message }; }
          trace.push({ tool: name, args: args || {}, summary: summarise(name, args, result) });
          if (result?.proposal_id) proposals.push(result.proposal_id);
          responses.push({ functionResponse: { name, ...(id ? { id } : {}), response: { result } } });
        }
        contents.push({ role: 'user', parts: responses });
        if (round === 9) reply = 'I ran out of analysis steps before finishing. Please narrow the question.';
      }
    } catch (e) {
      const fb = fallbackAnalyst(text);
      reply = fb.reply; trace = fb.trace; proposals = fb.proposals; mode = 'fallback';
      warning = `The AI provider could not be reached (${String(e.message).slice(0, 160)}). This answer comes from the built-in rule-based analyst.`;
    }
  }
  const meta = { mode, model, trace, proposals, warning };
  const r = run("INSERT INTO chat_messages(ts, role, content, meta) VALUES (?, 'assistant', ?, ?)", nowIso(), reply, JSON.stringify(meta));
  return { id: Number(r.lastInsertRowid), role: 'assistant', content: reply, meta, proposals: proposalRows(proposals) };
}

export function proposalRows(ids) {
  if (!ids?.length) return [];
  return all(`SELECT * FROM pending_actions WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids).map(p => ({ ...p, payload: JSON.parse(p.payload) }));
}
export function chatHistory() {
  const msgs = all('SELECT * FROM chat_messages ORDER BY id').map(m => ({ ...m, meta: JSON.parse(m.meta || '{}') }));
  const ids = msgs.flatMap(m => m.meta.proposals || []);
  const props = Object.fromEntries(proposalRows(ids).map(p => [p.id, p]));
  return msgs.map(m => ({ ...m, proposals: (m.meta.proposals || []).map(i => props[i]).filter(Boolean) }));
}

// ---------- rule-based fallback (no LLM). Limited, but every figure comes from the same live tools. ----------
const n = v => (v == null ? 'n/a' : Math.round(v).toLocaleString('en-IN'));
const pc = v => (v == null ? 'n/a' : (v * 100).toFixed(0) + '%');
const rs = v => (v == null ? 'n/a' : 'Rs ' + Math.round(v).toLocaleString('en-IN'));

export function fallbackAnalyst(text) {
  const q = text.toLowerCase();
  const trace = [], proposals = [];
  const use = (name, args = {}) => { const r = execTool(name, args); trace.push({ tool: name, args, summary: r?.error ? `error: ${r.error}` : 'ok' }); return r; };
  const ctx = A.context();
  const camps = A.campaignMetrics();
  const GENERIC = new Set(['campus', 'bangalore', 'festival', 'challenge', 'experience', 'always-on', 'backed', 'campaign']);
  const score = c => (q.includes(c.name.toLowerCase()) ? 10 : 0) + c.name.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 3 && !GENERIC.has(w) && q.includes(w)).length;
  const named = camps.map(c => [score(c), c]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0])[0]?.[1];
  const worst = () => [...camps].filter(c => c.status === 'active' && c.expected_attendees_to_date >= 50).sort((a, b) => (a.show_pace ?? 9) - (b.show_pace ?? 9))[0]
    || [...camps].filter(c => c.status === 'active').sort((a, b) => (a.reg_pace ?? 9) - (b.reg_pace ?? 9))[0];
  const head = `*Rule-based analyst (no LLM). As of ${ctx.asOf}.*\n\n`;
  const wantsTask = /(create|add|make|raise|open)\b.*\btask|task for/.test(q);

  if (/histor|campusfest|2025|benchmark|original data/.test(q)) {
    const h = use('get_historical_benchmark'); const t = h.totals;
    return { trace, proposals, reply: `${head}**CampusFest 2025 (original dataset, as of ${h.as_of})** — EVIDENCE\n- ${n(t.registrations)} external registrations, ${n(t.confirmed)} confirmed (${pc(t.confirm_rate)})\n- ${n(t.attended_registered)} registered people attended (${pc(t.show_rate)} of registrations) plus ${n(t.walk_ins)} walk-ins = **${n(t.unique_external_visitors)} unique external visitors**\n- Spend ${rs(t.spend)}: ${rs(t.cpr)} per registration, ${rs(t.cpa_registered)} per registered attendee\n- Best show rate: ${h.campaigns.slice().sort((a, b) => b.show_rate - a.show_rate).slice(0, 2).map(c => `${c.campaign_name} ${pc(c.show_rate)}`).join(', ')}; weakest: ${h.campaigns.slice().sort((a, b) => a.show_rate - b.show_rate).slice(0, 2).map(c => `${c.campaign_name} ${pc(c.show_rate)}`).join(', ')}\n\nRules applied: ${h.rules.slice(0, 3).join(' ')}` };
  }
  if (/forecast|predict|will we|projection|how many.*(attend|come)/.test(q)) {
    const b = use('get_forecast', { scenario: 'base' }), s = use('get_forecast', { scenario: 'stretch' });
    const gaps = b.campaigns.slice().sort((a, c) => (a.forecast - a.target) - (c.forecast - c.target)).slice(0, 2);
    return { trace, proposals, reply: `${head}**FORECAST — unique attendees**\n- Base: **${n(b.totals.forecast_unique)}** vs target ${n(b.totals.target)} (${pc(b.totals.pct_of_target)})\n- Stretch: **${n(s.totals.forecast_unique)}** vs stretch target ${n(s.totals.target)}\n- Actual so far (EVIDENCE): ${n(b.totals.attended_actual)} verified attendees\n- Biggest shortfalls in the base case: ${gaps.map(g => `${g.name} (${n(g.forecast)} vs ${n(g.target)})`).join('; ')}\n- Capacity: ${b.days.map(d => `${d.label} ${n(d.footfall)}/${n(d.cap)} (${d.kind})`).join('; ')}\n\nASSUMPTIONS: plan show rates, arrival mix by day, and ${pc(b.assumptions.carry_over)} of any observed arrival gap persisting.` };
  }
  if (/college|campus(es)?\b|zone/.test(q) && !named) {
    const r = use('get_breakdown', { dimension: 'college', min_registrations: 40, sort_by: 'show_pace', order: 'asc', limit: 40 });
    const rows = r.rows.filter(x => x.show_pace != null);
    const top = use('get_breakdown', { dimension: 'college', sort_by: 'attended', order: 'desc', limit: 5 }).rows;
    return { trace, proposals, reply: `${head}**Colleges — EVIDENCE**\n- Most actual attendees: ${top.map(c => `${c.name} (${n(c.attended)} of ${n(c.registrations)} registered)`).join('; ')}\n- Weakest arrival pace (attended vs expected by now): ${rows.slice(0, 5).map(c => `${c.name} [${c.zone}, ${c.distance_km} km] ${pc(c.show_pace)}`).join('; ')}\n- Strongest: ${rows.slice(-3).reverse().map(c => `${c.name} ${pc(c.show_pace)}`).join('; ')}\n\nPrioritise the weak-pace campuses with many registrations for confirmation pushes and transport; the data does not record why people did not come.` };
  }
  if (/creator|ambassador|referral/.test(q) && !/diagnos|why|problem|under/.test(q)) {
    const r = use('get_breakdown', { dimension: 'creator', sort_by: 'attended', order: 'desc', limit: 8 });
    const low = use('get_breakdown', { dimension: 'creator', min_registrations: 25, sort_by: 'show_pace', order: 'asc', limit: 5 });
    return { trace, proposals, reply: `${head}**Creators — EVIDENCE** (${r.total_groups} with tracked referrals)\n- Most verified attendees: ${r.rows.slice(0, 5).map(c => `${c.ref_code} (${c.college_name}) ${n(c.attended)} attended / ${n(c.registrations)} registered`).join('; ')}\n- Many registrations, weak arrivals: ${low.rows.map(c => `${c.ref_code} (${c.college_name}) ${pc(c.show_pace)} of expected`).join('; ')}\n\nReward on verified attendees, not registrations.` };
  }
  if (/budget|cost|cpa|cpr|spend|efficien|allocat/.test(q)) {
    use('get_campaigns');
    const fc = Object.fromEntries(A.forecast('base').campaigns.map(r => [r.id, r]));
    const rows = camps.map(c => `| ${c.name} | ${rs(c.spend)} of ${rs(c.budget)} | ${rs(c.cpr)} | ${rs(c.cpa)} | ${rs(fc[c.id].projected_cpa)} |`).join('\n');
    const best = camps.filter(c => fc[c.id].projected_cpa).sort((a, b) => fc[a.id].projected_cpa - fc[b.id].projected_cpa);
    return { trace, proposals, reply: `${head}**Cost per registration and per actual attendee**\n\n| Campaign | Spend | Per registration | Per attendee to date | Projected per attendee |\n|---|---|---|---|---|\n${rows}\n\nCost per attendee to date is partial while the festival is running (EVIDENCE so far); the projected figure divides the full budget by forecast attendees (FORECAST). Cheapest projected: ${best.slice(0, 2).map(c => c.name).join(', ')}. Most expensive: ${best.slice(-2).map(c => c.name).join(', ')}.` };
  }
  if (/overdue|task|deadline|stalled/.test(q) && !wantsTask) {
    const t = use('get_tasks', { status: 'open' });
    const od = t.tasks.filter(x => x.overdue);
    return { trace, proposals, reply: `${head}**Tasks** — ${t.count} open, ${od.length} overdue.\n${od.map(x => `- OVERDUE ${x.days_overdue}d: ${x.title} — ${x.owner_name}, due ${x.due_date} (${x.campaign_name})`).join('\n') || '- Nothing overdue.'}\n\nStalled campaigns: ${A.decisions().filter(d => d.stalled).map(d => d.name).join(', ') || 'none'}.` };
  }
  if (/scale|stop|change|priorit|recommend|decision|what should/.test(q) && !named && !wantsTask) {
    const d = use('get_decisions');
    return { trace, proposals, reply: `${head}**Scale / change / stop (rule engine)**\n${d.decisions.map(x => `- **${x.verdict.toUpperCase()}** — ${x.name}: ${x.reasons.join(' ')}`).join('\n')}\n\nThresholds are editable on the Decisions page.` };
  }
  if (named || wantsTask || /why|diagnos|underperform|problem|below|low|bottleneck|drop/.test(q)) {
    const c = named || worst();
    const d = use('diagnose_campaign', { campaign: String(c.id) });
    const m = d.campaign, z = d.gap_by_zone.filter(x => x.attendee_gap < 0);
    let reply = `${head}**${m.name}** — EVIDENCE\n- Registrations ${n(m.registrations)} vs ${n(m.expected_regs_to_date)} expected by now (${pc(m.reg_pace)}); ${pc(m.confirm_rate)} confirmed\n- Attended ${n(m.attended)} vs ${n(m.expected_attendees_to_date)} expected by now (${pc(m.show_pace)} of plan)\n- Forecast ${n(d.forecast_final_attendees)} vs target ${n(d.target_attendees)}\n`;
    if (z.length) reply += `- Gap by zone: ${z.slice(0, 3).map(x => `${x.name} ${n(x.attendee_gap)} (pace ${pc(x.show_pace)}, confirmed ${pc(x.confirm_rate)})`).join('; ')}\n- Weakest campuses: ${d.worst_colleges.slice(0, 3).map(x => `${x.name} (${x.distance_km} km, pace ${pc(x.show_pace)})`).join('; ')}\n`;
    reply += `\nThe data shows WHERE the gap is, not why individuals stayed away; distance and low confirmation are hypotheses to test.`;
    if (wantsTask || (m.show_pace != null && m.show_pace < 0.8)) {
      const owner = get('SELECT owner_id FROM campaigns WHERE id = ?', c.id).owner_id;
      const target = z.slice(0, 2).map(x => x.name).join(' and ') || 'low-conversion';
      const p = use('propose_task', { title: `Recover no-shows: confirm-or-release push for ${target} zone registrants (${m.name})`,
        description: `Arrivals are ${pc(m.show_pace)} of plan (${n(m.attended)} vs ${n(m.expected_attendees_to_date)} expected). Contact confirmed-but-absent registrants from ${target} campuses, ask them to re-confirm for the remaining days, and find out why they did not come.`,
        campaign: String(c.id), owner, due_date: ctx.asOf < ctx.fest.end ? addDay(ctx.asOf) : ctx.asOf, priority: 'high', next_action: 'Pull the list of registered-not-attended passes by campus and brief campus creators' });
      if (p.proposal_id) { proposals.push(p.proposal_id); reply += `\n\nI have **proposed a task** for ${p.proposal.owner_name} (due ${p.proposal.due_date}). Confirm it below to add it to the task board.`; }
    }
    return { trace, proposals, reply };
  }
  const o = use('get_overview');
  return { trace, proposals, reply: `${head}**Where we stand** — EVIDENCE unless marked\n- Registrations ${n(o.registrations)} of ${n(o.target_registrations)} target; ${pc(o.confirm_rate)} confirmed\n- Actual attendees ${n(o.attended)} (${pc(o.show_pace)} of what the plan expected by now); target ${n(o.target_attendees)}\n- FORECAST base ${n(o.forecast_base.forecast_unique)}, stretch ${n(o.forecast_stretch.forecast_unique)}\n- Spend ${rs(o.spend)} of ${rs(o.budget)}\n\nIn this mode I can answer about: a named campaign, diagnosis of underperformance, colleges, creators, costs and budget, forecast, tasks, scale/change/stop decisions and the CampusFest 2025 benchmark. For free-form questions, set GEMINI_API_KEY to enable the full analyst. If your question is outside these, the data here may not be able to answer it.` };
}
const addDay = d => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
