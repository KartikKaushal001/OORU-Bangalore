# Demo workflow: from a number on the dashboard to a task on the board

**OORU ’27 Growth Center · Kartik Kaushal**

One complete, live workflow, about four minutes. Nothing here is scripted: every screen is computed from the database, and you can change the data at any step.

Before you start: `npm run build && npm start`, open http://localhost:8787, and (optionally) open **Data & benchmarks → Reset** so the numbers below match. The simulated clock is the end of Day 1, 26 Feb 2027.

| # | Do this | What you should see |
|---|---|---|
| 1 | Open **Overview**. | 26,226 registrations (100% of target) but the base forecast is 18,091 attendees against a target of 18,713. “Needs attention” lists the Campus Creator Relay. |
| 2 | Look at the **Campaign performance** table. | Creator Relay: 5,108 registrations against a 4,840 target (106% of pace), yet only 936 attended against 1,426 expected by now. Arrivals are 66% of plan. Verdict: Change. |
| 3 | Click **Diagnose** beside the Relay (or the round analyst button at the bottom right, or **AI Growth Analyst** in the sidebar). | The AI Growth Analyst panel opens, calls `get_campaigns` and `diagnose_campaign` (shown under “Data used”), and reports that the gap sits in North and East campuses, 20+ km away, where arrivals are about 30% of plan and confirmation rates are under 60%. It says the data shows where the gap is, not why. |
| 4 | Read the recommendation. | A **Proposed task** card: a recovery push for those campuses, owned by Priya Menon (the campaign owner), due 27 Feb, high priority. The card says nothing changes until you confirm. |
| 5 | Click **Confirm and create task**. | A green event line: “User confirmed proposal… Task #… created”. |
| 6 | Open **Tasks**. | The task is in To do, tagged “AI · confirmed”, with owner and deadline. Open tasks went from 9 to 10. |
| 7 | Ask a follow-up in the chat: *“Which three colleges contribute most to that gap, and how far are they?”* | REVA University, Kristu Jayanti College and Presidency University, with their gaps and distances, from a fresh tool call. |
| 8 | Ask something the data cannot answer: *“Was it the weather?”* | The analyst says weather is not in the data and offers what the data can show instead. |
| 9 | Act on it. Open **Campaigns → Campus Creator Relay → Log performance**. Date 27 Feb 2027, Attended 600. Save. | The app clock moves to 27 Feb. Overview, the Relay’s arrival pace, cost per attendee, the forecast and the capacity bars all change. Mark the task **Complete** on the board. |
| 10 | Refresh the browser. | Everything is still there: the entry, the task, the chat. |

## Other things worth trying

- **Change a target.** Edit a campaign’s target attendees; pace, verdict and forecast gap recalculate.
- **Change an assumption.** On **Forecast & scenarios**, lower a show rate or the Day 3 cap and save. If demand exceeds a cap the app says how many people cannot be admitted.
- **Change a threshold.** On **Scale / change / stop**, raise the arrivals line from 0.80 to 0.97 and watch verdicts flip.
- **Go back in time.** Set the as-of date to 20 Jan 2027: no attendance yet, the forecast switches to the pre-festival method, and overdue tasks change.
- **Test the analyst on the original data.** *“In CampusFest 2025, how many unique external visitors attended, and how many check-in rows were duplicates?”* → 2,050 and 20. *“What was the registration count as of 1 March 2025?”* → 1,144, with no attendance leaking in from April.
- **Ask for a what-if.** *“If Day 3 capacity dropped to 10,000, what happens to the base forecast?”* The analyst runs the forecast with and without the change and does not save anything.
- **Run without a key.** Start the server without `GEMINI_API_KEY`: the same questions are answered by the rule-based analyst, labelled as such, and the propose-and-confirm flow still works.

## Automated version

With the server running:

```bash
npm test             # 25 checks: original data, independent recalculation of every metric, persistence
npm test -- --chat   # adds the analyst workflow: diagnose, propose, confirm, follow-up, unanswerable, historical
```
