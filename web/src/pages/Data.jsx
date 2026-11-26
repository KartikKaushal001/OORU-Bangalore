import React, { useEffect, useState } from 'react';
import { api, Card, DataTable, Tag, Empty, n, pct, inr } from '../ui.jsx';

export default function DataPage({ data, act, toast, ask }) {
  const [asOf, setAsOf] = useState('2025-04-20');
  const [h, setH] = useState(null), [err, setErr] = useState(null);
  useEffect(() => { setErr(null); api(`/historical?as_of=${asOf}`).then(setH).catch(e => setErr(e.message)); }, [asOf]);
  const p = data.provenance;
  const reset = async () => { if (window.confirm('Reset the live campaign to the original simulated state? Campaign edits, logged performance, tasks and chat history will be replaced. The original CampusFest 2025 dataset is not touched.')) { try { await act('/reset', 'POST', {}, 'Demo data reset'); } catch (e) { toast(e.message); } } };
  const perf = Object.fromEntries(p.performance.map(r => [r.data_source, r.n]));
  return (
    <div className="stack">
      <Card title="Where every number comes from">
        <div className="grid g4" style={{ fontSize: 13 }}>
          <div><Tag kind="original" /><p><b>Original historical data.</b> CampusFest 2025, the dataset supplied with the assignment: {n(p.original.tables.reduce((s, t) => s + t.rows, 0))} rows in {p.original.tables.length} tables, loaded unchanged and read-only. Used for benchmarks, the pace curve and analyst testing.</p></div>
          <div><Tag kind="simulated" /><p><b>Simulated data.</b> The OORU ’27 live campaign: {n(perf.simulated || 0)} performance rows generated from the plan with a fixed random seed, as of the end of Day 1.</p></div>
          <div><Tag kind="user" /><p><b>User-entered data.</b> {n(perf.user || 0)} performance row(s), plus any campaigns, tasks and assumptions you add or edit. Stored in SQLite and kept across restarts.</p></div>
          <div><Tag kind="forecast" /> <Tag kind="assume" /><p><b>Forecasts and assumptions.</b> Forecast attendance, projected costs and capacity use. Assumptions (show rates, arrival mix, venue caps) are editable and labelled wherever they appear.</p></div>
        </div>
        <div className="row" style={{ marginTop: 6 }}><button className="btn danger" onClick={reset}>Reset live campaign to the simulated starting state</button><span className="muted" style={{ fontSize: 12 }}>Database: data/growth-center.db · original CSVs: data/original/</span></div>
      </Card>
      <Card title="CampusFest 2025 — original dataset benchmark" hint="Computed live from the hist_* tables"
        right={<><label className="row" style={{ fontSize: 12.5 }}>As of <input type="date" style={{ width: 150 }} min="2025-01-15" max="2025-04-20" value={asOf} onChange={e => e.target.value && setAsOf(e.target.value)} /></label>
          <button className="btn sm" onClick={() => ask('Using the original CampusFest 2025 data, which campaigns converted registrations into verified attendance best, and what does that imply for our plan?')}>Ask the analyst</button></>}>
        {err && <div className="err">{err}</div>}
        {!h ? <Empty>Loading…</Empty> : (<>
          <div className="grid g4" style={{ marginBottom: 12 }}>
            <div className="kpi"><div className="lab">External registrations</div><div className="val num">{n(h.totals.registrations)}</div><div className="sub">goal {n(h.target?.registration_goal)} ({h.target?.target_version}) · {pct(h.totals.confirm_rate)} confirmed</div></div>
            <div className="kpi hero"><div className="lab">Unique external visitors</div><div className="val num">{n(h.totals.unique_external_visitors)}</div><div className="sub">{n(h.totals.attended_registered)} registered + {n(h.totals.walk_ins)} walk-ins · goal {n(h.target?.unique_external_visitors_goal)}</div></div>
            <div className="kpi"><div className="lab">Registration → attendance</div><div className="val num">{pct(h.totals.show_rate, 1)}</div><div className="sub">of registered external people were verified at the gate</div></div>
            <div className="kpi"><div className="lab">Cost per attendee</div><div className="val num">{inr(h.totals.cpa_registered)}</div><div className="sub">{inr(h.totals.spend)} spend of {inr(h.target?.marketing_budget_inr)} budget · {inr(h.totals.cpr)} per registration</div></div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <DataTable rows={h.campaigns} cols={[
              { key: 'campaign_name', label: 'Campaign', render: r => <b>{r.campaign_name}</b> },
              { key: 'reported_reach', label: 'Reported reach (summed)', right: true, render: r => n(r.reported_reach) },
              { key: 'sessions', label: 'Sessions', right: true, render: r => n(r.sessions) },
              { key: 'registrations', label: 'Registrations', right: true, render: r => n(r.registrations) },
              { key: 'session_to_reg', label: 'Session → reg', right: true, render: r => pct(r.session_to_reg, 1) },
              { key: 'confirm_rate', label: 'Confirmed', right: true, render: r => pct(r.confirm_rate) },
              { key: 'attended', label: 'Attended', right: true, render: r => <b>{n(r.attended)}</b> },
              { key: 'show_rate', label: 'Show rate', right: true, render: r => <span className={r.show_rate >= 0.75 ? 'good' : r.show_rate < 0.6 ? 'bad' : ''}>{pct(r.show_rate, 1)}</span> },
              { key: 'spend', label: 'Spend', right: true, render: r => inr(r.spend) },
              { key: 'cpr', label: 'Per registration', right: true, render: r => inr(r.cpr) },
              { key: 'cpa', label: 'Per attendee', right: true, render: r => inr(r.cpa) },
            ]} />
          </div>
          <div className="grid g2" style={{ marginTop: 12 }}>
            <div className="note"><b>Rules applied to the raw data.</b><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{h.rules.map(r => <li key={r}>{r}</li>)}</ul></div>
            <div className="note"><b>Data-quality checks.</b><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              <li>{h.data_quality.duplicate_daily_rows} duplicate daily-marketing rows, {h.data_quality.duplicate_history_rows} duplicate status-history rows and {h.data_quality.duplicate_checkin_rows} duplicate check-in rows removed (import retries).</li>
              <li>{h.data_quality.non_external_people} internal, staff and test identities excluded from attendee counts.</li>
              <li>{h.data_quality.unverified_or_denied_checkins} denied or unverified check-ins not counted as attendance.</li>
              <li>Registration status as of the selected day: {Object.entries(h.status_totals).map(([k, v]) => `${k} ${n(v)}`).join(' · ') || 'none yet'}.</li></ul></div>
          </div>
        </>)}
      </Card>
      <Card title="Recent changes" hint="Audit trail of edits, confirmations and resets">
        <DataTable rows={data.activity} empty="No changes yet. Edits you make will be listed here." cols={[
          { key: 'ts', label: 'When', render: r => new Date(r.ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) },
          { key: 'actor', label: 'By' }, { key: 'action', label: 'Action' }, { key: 'entity', label: 'What' }, { key: 'detail', label: 'Detail', render: r => <span style={{ fontSize: 12.5 }}>{r.detail}</span> },
        ]} />
      </Card>
    </div>
  );
}
