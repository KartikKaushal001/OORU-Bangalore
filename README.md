# OORU ’27 Growth Center

**RISA Growth APM Assignment · Challenge A: Attendee Growth · Bengaluru**
**Author: Kartik Kaushal**

A working command center for a college-festival growth team whose one job is to maximise the number of people who **actually attend**. It has an analytics dashboard, campaign and task management, an attendance forecast with scenarios, and an embedded AI Growth Analyst that answers from the app’s live data and turns its recommendations into tasks a person confirms.

| Deliverable | Where |
|---|---|
| Three-slide strategy (PDF), detailed version | `deliverables/OORU27_Attendee_Growth_Strategy_Detailed_Kartik_Kaushal.pdf` — dense layout with a contents rail, the audience table with “why prioritise”, stress tests, the plan and a real app screenshot |
| Three-slide strategy (PDF), presentation version | `deliverables/OORU27_Attendee_Growth_Strategy_Kartik_Kaushal.pdf` — the same strategy and numbers at larger type. Submit one of the two |
| Editable presentation | `deliverables/OORU27_Attendee_Growth_Strategy_Kartik_Kaushal.pptx` (native shapes and text boxes; uses the Inter and Sora typefaces). Also the Slides deck (link in the hand-over note). Build sources: `deliverables/slides-source/` |
| Working product | Live at https://ooru-growth-center.onrender.com (free Render instance: the first load can take up to a minute). To run it locally: `npm install && npm run build && npm start`, then http://localhost:8787 |
| Calculations and assumptions | `deliverables/OORU27_Calculations_and_Assumptions_Kartik_Kaushal.xlsx` (live formulas) |
| Demo workflow | `docs/DEMO_WORKFLOW.md` |
| Compliance checklist against the problem statement | `docs/PS_COMPLIANCE_CHECKLIST.md` |
| Original dataset, untouched | `data/original/` (the supplied workbook plus one CSV per sheet) |

---

## 1. The strategy in one page

**City: Bengaluru.** Bengaluru Urban has 1,106 colleges, more than any other district in India (AISHE 2021-22). Its fests already draw large crowds (Utsav reports about 40,000 footfall, Unmaad 35,000+, both self-reported). A 104 km metro carrying about 9 lakh riders a day makes a cross-city trip realistic. And since the June 2025 stadium crush, crowd approvals rest on audited venue capacity, which makes capacity a hard planning limit rather than an afterthought.

**The fest: OORU ’27** (26–28 February 2027; “ooru” is Kannada for town). The idea is Kartik’s: turn a college festival into a city-wide youth movement with several reasons to come rather than one.

- **Bangalore Campus Talent League.** Online and offline auditions in eight art forms (classical dance including Bharatanatyam, contemporary dance, beatboxing, rap, stand-up comedy, bands, singing, theatre), qualifiers at 12 hub campuses, finals at the fest.
- **Campus Creator Relay.** 240 student creators with college-specific referral codes, paid per verified attendee.
- **Prize Pool Challenge.** Three open championships with headline prize money.
- **Demand-Backed Headliner.** A student-voted artist closes the final night, booked only after a pre-registration test.
- **Festival Carnival Experience.** Arcade, VR, simulators, food street and brand zones that fill the daytime.

**The target.** Base case **18,713 unique attendees** from 26,140 registrations. Stretch demand is 25,209, but the venue admits 37,000 passes across three days, so the stretch target is **23,070**.

**What the supplied data taught me.** In CampusFest 2025, 69% of registrants showed up. People who came through a friend, a club or their college showed up at 75–86% and cost ₹69–108 each. People who came through paid social or a creator post showed up at 50% and cost ₹274–337 each. Reminder emails made no measurable difference (69.0% against 68.7%). So the plan puts its resources behind community-led channels, redesigns the creator idea around referral codes and verified attendance, and treats the headliner, the most expensive attendee we buy, as a gated bet.

**The calls.** Double down on the Talent League and the Creator Relay (62% of the bets’ attendees for 25% of their budget). Gate the headliner’s ₹25L behind a 22 January pre-registration test. Run the Prize Pool and the Carnival lean. Reject blanket paid-social blasts, reminder emails as a show-up fix, and adding more events.

Full numbers: the calculation workbook. Scale, change and stop thresholds: Slide 3 and the workbook’s Thresholds sheet.

---

## 2. Run it

Requires **Node.js 22.13 or newer** (it uses Node’s built-in SQLite; tested on Node 24).

```bash
npm install
npm run build        # builds the React front end into dist/
npm start            # serves the app and API on http://localhost:8787
```

**AI analyst.** Copy `.env.example` to `.env` and set `GEMINI_API_KEY` (free key from Google AI Studio). The key is read only by the server and is never sent to the browser. Without a key the app still works: a rule-based analyst answers from the same live tools and says so.

| Variable | Purpose | Default |
|---|---|---|
| `GEMINI_API_KEY` | Enables the LLM analyst | none (rule-based fallback) |
| `GEMINI_MODEL` | Preferred model | `gemini-flash-latest`, with automatic failover |
| `PORT` | HTTP port | `8787` |
| `DATA_DIR` | Where the SQLite file lives | `./data` |

Other commands: `npm test` (end-to-end checks against a running server; add `-- --chat` to include the analyst workflow), `npm run reset` (restore the simulated starting state), `npm run dev` + `npm run dev:web` (API with reload, Vite dev server).

**Deploying.** The app is one long-running Node process that serves the API and the built front end, with a SQLite file on disk. That rules out static and serverless hosts: on Vercel only the front end is built, so every `/api` call returns 404. Use a host that runs a Node web service.

*Render (blueprint included).* The repository has a `render.yaml`. In Render choose New → Blueprint, pick this repository, and enter `GEMINI_API_KEY` when asked. Build command `npm install --include=dev && npm run build`, start command `npm start`, health check `/api/health`, Node 24 (`.node-version`). A cold start seeds the database in under a second.

*What to expect on a free plan.* A free instance sleeps when idle and its disk is not kept, so the data returns to the simulated starting state when it wakes or redeploys. Changes persist for as long as the instance stays up. For data that survives restarts, attach a persistent disk and set `DATA_DIR` to its mount path.

*Public exposure.* There is no login, so anyone with the link can edit data or press Reset. The analyst is rate-limited (25 questions per visitor and 150 in total per 10 minutes; `CHAT_LIMIT_PER_VISITOR`, `CHAT_LIMIT_TOTAL`) to protect the API key’s quota.

---

## 3. What is in the product

| Page | What it does |
|---|---|
| **Overview** | Funnel from reach to interest, registrations, confirmed and actual attendees; target against actual; registration and attendance trend against the plan curve; capacity by day; campaign table; colleges; an attention list. |
| **Campaigns** | Create, edit and delete campaigns (name, type, audience, colleges, owner, dates, budget, targets, status, notes). Open one to log performance, set actual totals, see its tasks and its programme data (competitions, carnival experiences, artist poll). |
| **Audience & colleges** | Segments with addressable and reachable sizes; 40 partner campuses with registrations, confirmations, attendance and arrival pace; creator leaderboard by referral code. |
| **Budget & costs** | Spend against budget; cost per registration and per actual attendee, to date and projected; where an extra rupee goes furthest. |
| **Forecast & scenarios** | Base and stretch forecasts. Editable assumptions: expected registrations, show rate per campaign, no-show adjustment, carry-over, venue caps. Capacity check. |
| **Scale / change / stop** | A rule verdict for every campaign with the numbers behind it, editable thresholds, one-click task creation. |
| **Tasks** | Board with owners, deadlines, priority, status, next action; overdue and stalled flags. |
| **Data & benchmarks** | Where every number comes from, the CampusFest 2025 benchmark computed live for any as-of date, an audit trail, and a reset. |
| **AI Growth Analyst** | Opens from the sidebar or the round button at the bottom right of every page, as a panel that animates in above the button. |

**Everything is computed.** No dashboard value is hardcoded. Each mutation returns the recomputed state, so every page updates together, and all changes are stored in SQLite and survive a restart.

**The as-of date.** The header date controls what the app treats as “today”. All metrics use rows dated on or before it, and tasks are overdue relative to it. The simulated campaign starts at the end of Day 1 (26 Feb 2027) so there is actual attendance to analyse while two festival days are still open to influence. Move the date back to see the pre-festival view. Logging an entry dated later moves the clock forward.

### How the key numbers are calculated

- Registration conversion = registrations ÷ unique reach. Attendance conversion = actual attendees ÷ registrations. Overall = actual attendees ÷ unique reach.
- Cost per registration = campaign spend ÷ registrations. Cost per actual attendee = campaign spend ÷ actual attendees. During the festival the “to date” figure is partial, so the app also shows a projected figure (budget ÷ forecast attendees).
- **Unique reach** is summed campaign reach × 0.77, an overlap assumption shown wherever it is used.
- **Registration pace** compares registrations with a plan curve whose shape is learned from CampusFest 2025 registration timing.
- **Arrivals against plan** = verified attendees ÷ (registrations × plan show rate × share of arrivals planned up to the as-of day).
- **Forecast.** Before the festival: (registrations + expected extra) × show rate. During it: attendees so far + remaining registrants × show rate, reduced by the observed arrival shortfall × a carry-over factor. Each day’s footfall is capped at the venue limit; excess demand is turned away and unique attendees fall accordingly.
- **Attribution** is last-touch: the campaign recorded at registration. Each person is counted once.

---

## 4. The AI Growth Analyst

The model does not answer from memory. It calls tools that query the live database, then explains the result.

| Tool | Returns |
|---|---|
| `get_overview`, `get_campaigns`, `get_breakdown` | Funnel, per-campaign metrics, and breakdowns by college, zone, segment or creator |
| `diagnose_campaign` | Where a campaign’s attendance gap comes from, ranked by zone, college and segment |
| `get_forecast` | Base or stretch forecast; `what_if` tests changes without saving them and returns the unchanged baseline alongside |
| `get_decisions`, `get_tasks`, `get_program_data` | Rule verdicts, tasks, competitions, experiences and the artist poll |
| `get_historical_benchmark` | The CampusFest 2025 funnel as of any date, with the dataset’s rules applied |
| `run_sql` | A read-only SELECT for anything else, on a separate read-only connection, in a worker thread with a five-second limit |
| `propose_task`, `propose_campaign_update` | A proposal card. Nothing is saved until the user confirms |

Guardrails in the server, not just the prompt:

- **No unconfirmed changes.** The analyst can only propose. Confirm or Dismiss is a button in the app.
- **No claimed actions.** If a draft says “I have proposed a task” without a tool call behind it, the server sends it back.
- **No ungrounded figures.** If a draft quotes numbers in a turn where no tool was called, the server sends it back.
- **Honest uncertainty.** The prompt separates evidence, assumptions and forecasts, and lists what the data cannot answer (reasons for individual no-shows, weather, sentiment, anything after the as-of date).
- **Resilience.** Requests are hedged across a chain of Gemini models, so one overloaded model does not take the analyst down. If none answers, the rule-based analyst responds and says so.

The original dataset is loaded untouched into `hist_*` tables, with views that apply its rules: duplicates from import retries removed, external people only, attendance counted as distinct people with an admitted and verified check-in, and the latest status version as of the selected date.

---

## 5. Data

| Kind | What | How it is marked |
|---|---|---|
| **Original historical data** | CampusFest 2025, the supplied attendee dataset (about 28,000 rows across 11 sheets). Read-only. | “Original data” |
| **Simulated data** | The OORU ’27 live campaign: about 10,000 performance rows generated from the plan with a fixed random seed, plus competitions, carnival zones, an artist poll and tasks. | “Simulated” |
| **User-entered data** | Anything added or edited in the app, and tasks or changes confirmed from an analyst proposal. | “User-entered” / “AI · confirmed” |
| **Forecasts and assumptions** | Forecast attendance, projected costs, show rates, arrival mix, venue caps, the reach overlap factor. | “Forecast” / “Assumption” |

**Privacy.** The live campaign stores counts, not people. Creators are pseudonymous handles with referral codes. The historical dataset is synthetic by its own description. College names are real institutions used as a target list; every performance figure attached to them is simulated, and no partnership is implied.

**Checks I ran on the original data.** 2,800 external registrations, 2,500 confirmed, 1,925 registered attendees plus 125 walk-ins = 2,050 unique external verified visitors; spend ₹2,74,000. Duplicates removed: 2 daily-marketing rows, 4 status-history rows, 20 check-in rows. 60 internal, staff and test identities and 80 denied or unverified check-ins excluded. The app reproduces these figures (`npm test`).

---

## 6. Assumptions and how I would validate them

| Assumption | Value | Validation |
|---|---|---|
| Host campus size | 10,000 students | Confirm with the host institution |
| Venue caps | 10,000 / 12,000 / 15,000 passes | Venue safety audit and police approval; the 15,000 uses 1.5 persons per sq m against the common 2 per sq m guideline |
| Partner campuses | 40 (55 in the stretch case), about 2.48 lakh students | Signed partner list; 8 enrolments are sourced, 32 assumed |
| Show rates | 50% broadcast to 86% competitors | Anchored on CampusFest 2025; re-fit weekly from confirmation rates and then Day 1 arrivals |
| Reach-to-registration rates | 2% general audience to 63% host campus | Week-one pilot: 2 campuses and 20 creators |
| Budget | ₹54.1L base, ₹62L stretch | The brief sets none; ₹25L is locked behind the headliner gate |
| Artist fee | ₹18L | Quotes after the vote; research gives ₹10–50L+ for top-tier singers |
| Reach overlap | 0.77 | De-duplicated pass list after week two |
| Days per attendee | 1.63 | CampusFest was 1.35 over two days |

### Numerical audit (how the slide figures reconcile)

The workbook’s **Audit** sheet computes each of these from the model.

| Point | Reconciliation |
|---|---|
| Stretch attendees | Five bets 19,033 + host campus and on-spot 6,176 = 25,209 people who turn up. The day caps admit 37,000 of the 40,431 check-ins they would need, so 23,070 people get in and 2,139 do not. The 5,300 host and on-spot figure belongs to the base case (13,413 + 5,300 = 18,713). |
| Creator Relay ₹40 and ₹75 | ₹40 is the bounty per verified attendee (about ₹1.35L at base attendance). ₹75 is the Relay’s whole budget per sign-up (₹3.6L ÷ 4,840 = ₹74). The bounty is one part of that budget. |
| Headliner ₹18L and ₹25L | ₹25L is the total headliner budget: ₹18L artist fee + ₹5L arena production + ₹2L vote and promotion. The ₹18L is the fee, not an advance; half of it is paid once the 22 January gate clears. |
| ₹123 per attendee | (₹54.1L − ₹18L artist fee − ₹5L arena production − ₹8L prize money) ÷ 18,713 = ₹123. An earlier slide label named only the fee and prizes; the calculation always excluded the arena production as well. Excluding only fee and prizes gives ₹150; excluding the whole Headliner and Prize Pool budgets gives ₹110. |
| Unique reach | 4,61,240 is the sum of the audience rows, where each person sits in one audience. Campaign reach sums to 5,97,000 because one student can be reached by two campaigns. The ratio, 0.77, is the overlap assumption the app applies. |
| Stretch show rate | 75.0% is the share of the 33,620 stretch registrants who turn up. After the venue cap, admitted ÷ registered is 68.6%. Capping passes at about 30,800 at sign-up would fill the venue with no one turned away. |

Open points, flagged rather than filled in: the stretch unique reach of 5.6 lakh is asserted, not modelled segment by segment; the other-college addressable base is rounded (2,05,400 by subtraction, 2,05,000 in the plan); and whether the stretch case issues all 33,620 passes or caps them near 30,800 is a policy choice the plan leaves open.

---

## 7. External sources

Retrieved 26 November 2026. Footfall figures are self-reported by the fests. The full list with URLs is in the workbook’s Sources sheet.

- Colleges by district, AISHE 2021-22, via PTI / The South First: https://thesouthfirst.com/pti/karnataka-has-3rd-highest-number-of-colleges-in-india-aishe-report/
- Namma Metro length and ridership: https://en.wikipedia.org/wiki/Namma_Metro
- BMSCE Utsav report: https://bmsce.ac.in/assets/files/Utsav-Envisage%20Report.pdf · Unmaad: https://en.wikipedia.org/wiki/Unmaad
- No-show rates for free events (PheedLoop): https://pheedloop.com/blog/event-data-lab-report-5
- Standing-crowd density guideline (WA Health): https://smhs.health.wa.gov.au/~/media/Corp/Documents/Health-for/Environmental-health/Public-Events/2022-Event-Guidelines/14293-Events-Guidelines-2022-section-7.pdf
- 2025 Bengaluru crowd crush: https://en.wikipedia.org/wiki/2025_Bengaluru_crowd_crush
- Karnataka police SOP for large events: https://thesouthfirst.com/karnataka/explained-karnatakas-new-sop-for-managing-crowds-at-large-events-and-public-protests/
- Karnataka Crowd Control Bill 2025 (PRS): https://prsindia.org/bills/states/the-karnataka-crowd-control-management-of-crowds-at-events-and-places-of-assembly-bill-2025
- Artist fees (StarClinch): https://starclinch.com/blog/guide-artist-booking-prices-in-india/
- Instagram ad costs in India (upGrowth): https://upgrowth.in/instagram-ads-pricing-india-2026/
- University enrolments: Wikipedia pages citing NIRF for Christ, PES, RVCE, BMSCE, Bangalore University and St Joseph’s; Jain University’s site; Careers360 for Mount Carmel.

Not found, and therefore assumed: district-level enrolment and youth population, a registration-to-attendance benchmark for Indian college fests, and whether the Crowd Control Bill has been enacted.

---

## 8. Tools used

| Tool | Use | Plan |
|---|---|---|
| Claude Code (Anthropic) | Pair-built the code, analysis, slides and documents with me | [Kartik to confirm plan] |
| Node.js 24, Express 4 | API server | Open source |
| `node:sqlite` | Storage | Built into Node |
| React 18, Vite 6 | Front end | Open source |
| Google Gemini API | The analyst’s language model, via a server-side call | [Kartik to confirm; behaves like the free tier] |
| Python, pandas, openpyxl | Dataset analysis, the calculation workbook | Open source |
| Headless Chrome | PDF export of the slides | Free |

No templates or third-party UI kits were used; the charts are hand-written SVG. What I verified myself: the historical figures (independently in pandas and in the app’s SQL), the plan reconciliation (workbook recalculated in Excel with zero formula errors), persistence and recalculation (`npm test`, 25 checks, which also recompute every campaign metric and the forecast formula independently from the database and compare them with what the app shows), and the insight-to-action workflow in the browser.

---

## 9. Known limitations

- **Simulated live data.** OORU ’27 has not happened. The live campaign is a simulation built to exercise the product, including a deliberate problem (Creator Relay registrations that do not turn into arrivals from far campuses).
- **Hosted on a free plan.** The live site runs on a free Render instance, which sleeps when idle and does not keep its disk. Data returns to the simulated starting state when it wakes or redeploys; changes persist only while it stays up. A persistent disk would fix this.
- **No login.** Anyone who can open the app can edit it. A real deployment needs authentication and per-user audit entries.
- **Aggregate data model.** The live campaign stores daily counts by campaign, college, segment and creator, not individual passes. Uniqueness depends on the gate system de-duplicating before logging, and questions about one person’s journey cannot be answered.
- **Last-touch attribution.** A headliner’s effect on other campaigns’ registrants is not credited to it, so campaign-level cost per attendee is an estimate.
- **Forecast is a simple model.** It uses plan show rates and an arrival-pace adjustment, not a fitted statistical model, and gives no confidence interval.
- **Analyst model quality varies.** While I was testing, Google’s main Flash models were overloaded and the analyst ran on a smaller model through the failover chain. The guardrails caught the errors I saw (a claimed action with no tool call, figures quoted without a query), but an LLM can still misread a result. The “Data used” line under each answer shows which tools it called.
- **Slides.** The PDF was rendered from the same slide files as the editable deck, by a local browser. The deck’s own PowerPoint export may differ slightly in spacing; I did not test it.
- **College data.** 32 of 40 enrolments, and all distances, are approximations relative to an assumed host campus.
