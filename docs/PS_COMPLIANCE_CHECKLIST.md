# Compliance checklist against the RISA Growth APM problem statement

**Challenge A: Attendee Growth · Bengaluru · Kartik Kaushal**

Each line quotes or paraphrases a requirement from the assignment PDF and says where it is met. “Verified” means I checked it by running it; “Not verified” items are listed honestly at the end.

## Framing

| Requirement | Status | Where |
|---|---|---|
| Choose a Tier 1 Indian city and justify it | Met | Slide 1 “Why Bengaluru”; README §1 |
| Choose one challenge | Met: Challenge A, attendee growth | All deliverables |
| Maximise people who actually attend | Met | Headline metric everywhere is verified attendees; registrations are an intermediate step |

## Part 1: three slides

| Requirement | Status | Where |
|---|---|---|
| Exactly three slides | Verified: each PDF has 3 pages (16:9); the deck has 3 slides | Two versions of the same strategy exist, detailed and presentation. Submit one |
| Name on the first slide | Met | Slide 1, top right (also on slides 2 and 3) |
| **Slide 1.** Highest outcome and why to believe it | Met | 18,713 base, 23,070 stretch, with the funnel behind it |
| Target audiences, potential size, why prioritised | Met | Slide 1 table: addressable, reach, registrations per audience; workbook “Audience model” gives the basis for each |
| Funnel from reach to registrations to actual attendees | Met | Slide 1 table and funnel strip |
| Conversions, acquisition costs, capacity constraints | Met | Reach→registration and show rates per audience; ₹207 per registration, ₹289 per attendee; day caps and utilisation |
| Realistic base case and ambitious stretch target | Met | Base 18,713; stretch 23,070 and what has to go right |
| Evidence-based assumptions, accurate calculations | Verified: workbook recalculated in Excel, zero formula errors; audience and campaign views reconcile to 0 | Workbook |
| **Slide 2.** Five distinct strategies, ranked | Met | Talent League, Creator Relay, Prize Pool, Headliner, Carnival |
| Concept and why it could work | Met | Slide 2 table, column 2 |
| Expected incremental contribution | Met | Base → stretch attendees per bet; totals reconcile to Slide 1 |
| Budget, resources, timeline | Met | Budget and cost per attendee, team, weeks |
| How to test it and which KPIs | Met | Slide 2 last column |
| A prioritisation framework | Met | Weighted score, five criteria; ratings in the workbook |
| Constraints, dependencies, risks, overlap | Met | “Overlap” card; one-person-one-campaign attribution |
| Explicit bets: double down, deprioritise, reject | Met | “The calls” card |
| **Slide 3.** Critical variables and biggest risks, per idea | Met | Slide 3 table, column 2 |
| Early signals | Met | Column 3 |
| Measurable thresholds to scale, change or stop | Met | Columns 4–6, numeric; reasoning in the workbook “Thresholds” sheet |
| Actions when performance changes | Met | Each threshold names the move |
| How the dashboard and AI tools help | Met | “The loop” and “Seen in the Growth Center” cards |

## Part 2: the Growth Center

| Requirement | Status | Where |
|---|---|---|
| A working dashboard, campaign management tool and embedded AI chatbot | Verified in the browser | The app |
| **1. Measure.** Complete funnel, campaign KPIs, targets vs actuals, conversion rates, budgets, projected outcomes | Verified | Overview, Campaigns, Budget, Forecast |
| **2. Diagnose.** Which campaigns perform, which do not, bottlenecks, drivers | Verified | Arrivals vs plan per campaign, college, zone, segment, creator; attention list; `diagnose_campaign` |
| **3. Support decisions.** Prioritise, allocate, scale / change / stop | Verified | Scale / change / stop page with editable thresholds; budget reallocation estimate |
| **4. Manage execution.** Campaigns, tasks, owners, deadlines, action items | Verified | Campaigns and Tasks pages: create, edit, delete, complete |
| Changes to underlying data update the analytics | Verified by `npm test` (25 checks) | Logging 250 attendees moved the dashboard and the forecast; every campaign metric and the forecast formula match an independent recalculation from the database |
| **5. AI analyst.** Understand your data, not generic knowledge | Verified | Tool-calling against the live database; “Data used” trace on every answer |
| Analyse and diagnose; distinguish evidence from assumptions | Verified | Diagnosis by zone and college; labels in answers |
| Recommend actions with data-backed reasoning | Verified | e.g. where the next ₹1 lakh should go, with cost per attendee |
| Connect to execution with user confirmation | Verified | Proposal card → Confirm → task with owner and deadline |
| Handle uncertainty; say when evidence is insufficient | Verified | Weather question declined; “the data shows where, not why” |
| Not decorative, hardcoded or generic | Met | No canned answers; server-side guardrails against ungrounded figures and claimed actions |
| One complete workflow demonstrated | Verified in the browser and by `npm test -- --chat` | `docs/DEMO_WORKFLOW.md` |
| Follow-up questions | Verified | “Which three colleges…” answered from a fresh tool call |
| Acknowledge when data cannot answer | Verified | As above |
| Functional, persistent changes, reliable updates | Verified | SQLite; re-read after write in `npm test`; survives restart |
| Original data for the chosen track kept available for chatbot testing | Verified | `data/original/`; `hist_*` tables; 2,800 / 2,050 / ₹2,74,000 reproduced |
| Unfamiliar questions, changed data, calculations | Partly verified | `run_sql` and what-if forecasts tested; see limits below |
| Clearly distinguish sourced facts from assumptions | Met | Tags in the app, evidence key on Slide 1, labelled sheets in the workbook |

## Submission requirements

| Requirement | Status | Where |
|---|---|---|
| Three-slide PDF with name on the first slide | Met | `deliverables/OORU27_Attendee_Growth_Strategy_Detailed_Kartik_Kaushal.pdf` (detailed) or `deliverables/OORU27_Attendee_Growth_Strategy_Kartik_Kaushal.pdf` (presentation) |
| Working product: accessible link or demo | **Met** | Live at https://ooru-growth-center.onrender.com (and runs locally with `npm install && npm run build && npm start`) |
| README: research, assumptions, calculations, sources, framework, setup, tools, limitations | Met | `README.md` and the workbook |

## Re-check against the problem statement, 26 Nov 2026

Re-read all four pages of the assignment after the app redesign, the detailed PDF, and the Render deployment. Every Part 1 and Part 2 requirement is covered. Two points changed: “why you’d prioritise” each audience was thin in the presentation version and is now an explicit column in the detailed PDF; and the Audience page no longer counts host-campus students inside the South zone. The working Growth Center is live on Render with Gemini tool-calling enabled.

## Not verified, or not done

- **Free-tier Render hosting caveats.** The live service runs on a free Render instance, so a cold start can take up to a minute and the ephemeral disk resets to the simulated starting state when the instance sleeps or redeploys (changes persist while awake).
- **The deck’s own PowerPoint/PDF export** was not tested. The submitted PDF was rendered locally from the same slide files.
- **The analyst ran on Gemini’s Flash/Flash-Lite failover chain during earlier overload tests**, because Google’s primary Flash models were intermittently throttled. Reviewers asking unfamiliar questions may still hit model variance; the “Data used” trace shows what it queried.
- **Analyst accuracy is not guaranteed.** In testing it once reported the confirmed count when asked for registrations as of a past date; the prompt and tool descriptions were tightened afterwards. Reviewers asking unfamiliar questions may still find errors; the “Data used” trace shows what it queried.
- **No photographs** were used on the slides, although the original brief mentioned festival imagery: none were supplied, and stock images were ruled out.
