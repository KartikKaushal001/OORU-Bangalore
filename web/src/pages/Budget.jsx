import React, { useState } from 'react';
import { Card, Kpi, DataTable, Bar, Tag, n, pct, inr } from '../ui.jsx';

export default function Budget({ data, ask }) {
  const { overview: o, campaigns, forecast } = data;
  const fc = Object.fromEntries(forecast.base.campaigns.map(r => [r.id, r]));
  const [extra, setExtra] = useState(100000);
  const rows = campaigns.map(c => {
    const fcRow = fc[c.id];
    const forecastAtt = fcRow?.forecast;
    const ceiling = c.stretch_attendees || c.target_attendees || 0;
    const headroom = ceiling > 0 ? Math.max(0, ceiling - (forecastAtt || 0)) : null;
    return { ...c, forecast: forecastAtt, proj_cpa: fcRow?.projected_cpa, headroom };
  });
  const maxCpa = Math.max(...rows.map(r => r.proj_cpa || 0), 1);
  const live = o.phase !== 'pre';
  const T = k => rows.reduce((s, r) => s + (r[k] || 0), 0);
  const allocRows = [...rows]
    .filter(r => r.proj_cpa && r.status === 'active')
    .map(r => {
      const linearGain = extra / r.proj_cpa;
      const cappedGain = r.headroom != null ? Math.min(linearGain, r.headroom) : linearGain;
      return { ...r, linearGain, cappedGain, isCapped: r.headroom != null && linearGain > r.headroom };
    })
    .sort((a, b) => b.cappedGain - a.cappedGain || a.proj_cpa - b.proj_cpa);
  return (
    <div className="stack">
      <div className="grid g4">
        <Kpi label="Total budget" value={inr(o.budget)} sub={`${campaigns.length} campaigns`} />
        <Kpi label="Spent to date" tag="actual" value={inr(o.spend)} sub={`${pct(o.budget_used)} used · ${inr(o.budget - o.spend)} left`} />
        <Kpi label="Cost per registration" tag="actual" value={inr(o.cpr)} sub="spend ÷ registrations generated" />
        <Kpi hero label="Cost per actual attendee" tag="forecast" value={inr(forecast.base.totals.projected_cpa)} sub={<>budget ÷ forecast attendees · {inr(o.cpa)} on attendance to date</>} />
      </div>
      <Card title="Campaign efficiency" hint="Cost per registration = spend ÷ registrations · cost per attendee = spend ÷ actual attendees"
        right={<button className="btn sm" onClick={() => ask('Which campaigns give us the most actual attendees per rupee, and where should extra budget go?')}>Ask the analyst</button>}>
        <div style={{ overflowX: 'auto' }}>
          <DataTable rows={rows} initialSort={{ key: 'proj_cpa', dir: 'asc' }} cols={[
            { key: 'name', label: 'Campaign', render: r => <b>{r.name}</b> },
            { key: 'budget', label: 'Budget', right: true, render: r => inr(r.budget) },
            { key: 'spend', label: 'Spent', right: true, render: r => inr(r.spend) },
            { key: 'budget_used', label: 'Used', render: r => <div className="row" style={{ flexWrap: 'nowrap' }}><Bar value={r.budget_used || 0} max={1} tone={r.budget_used > 1 ? 'b' : ''} /><span className="num">{pct(r.budget_used)}</span></div> },
            { key: 'registrations', label: 'Registrations', right: true, render: r => n(r.registrations) },
            { key: 'cpr', label: 'Per registration', right: true, render: r => inr(r.cpr) },
            { key: 'attended', label: 'Attended', right: true, render: r => n(r.attended) },
            { key: 'cpa', label: 'Per attendee, to date', right: true, render: r => <span title="Partial while the festival is running">{inr(r.cpa)}</span> },
            { key: 'proj_cpa', label: 'Per attendee, projected', right: true, render: r => <b>{inr(r.proj_cpa)}</b> },
            { key: 'plan_cpa', label: 'Planned', right: true, render: r => <span className={r.proj_cpa > r.plan_cpa * 1.1 ? 'bad' : 'good'}>{inr(r.plan_cpa)}</span> },
          ]} foot={<tr><td>Total</td><td className="r num">{inr(T('budget'))}</td><td className="r num">{inr(T('spend'))}</td><td>{pct(o.budget_used)}</td><td className="r num">{n(T('registrations'))}</td><td className="r num">{inr(o.cpr)}</td><td className="r num">{n(T('attended'))}</td><td className="r num">{inr(o.cpa)}</td><td className="r num">{inr(forecast.base.totals.projected_cpa)}</td><td className="r num">{inr(T('budget') / T('target_attendees'))}</td></tr>} />
        </div>
        <div className="note" style={{ marginTop: 10 }}>
          <Tag kind="actual" /> “to date” figures divide spend so far by attendees so far{live ? '; during the festival they are partial because most attendance is still to come' : '; before the festival there are no attendees, so only cost per registration is meaningful'}.
          {' '}<Tag kind="forecast" /> “projected” divides the full campaign budget by forecast attendees. Attribution is last-touch (the campaign recorded at registration), so a headliner’s pull on other campaigns’ registrants is not credited to it: treat campaign-level cost as an estimate.
        </div>
      </Card>
      <div className="grid g2">
        <Card title="Projected cost per attendee" hint="Lower is better">
          <div className="stack" style={{ gap: 10 }}>
            {[...rows].filter(r => r.proj_cpa).sort((a, b) => a.proj_cpa - b.proj_cpa).map(r => (
              <div key={r.id}>
                <div className="row" style={{ justifyContent: 'space-between', fontSize: 13 }}><span>{r.name}</span><b className="num">{inr(r.proj_cpa)}</b></div>
                <Bar value={r.proj_cpa} max={maxCpa} tone={r.proj_cpa > r.plan_cpa * 1.1 ? 'b' : 'c'} mark={r.plan_cpa} />
              </div>
            ))}
            <div className="muted" style={{ fontSize: 12 }}>The black marker is the planned cost per attendee.</div>
          </div>
        </Card>
        <Card title="Where would extra budget go furthest?" hint="Estimate">
          <div className="row" style={{ marginBottom: 10 }}>
            <span style={{ fontSize: 13 }}>If we had an extra</span>
            <select value={extra} onChange={e => setExtra(Number(e.target.value))} style={{ width: 120 }}>{[50000, 100000, 200000, 500000].map(v => <option key={v} value={v}>{inr(v)}</option>)}</select>
          </div>
          <DataTable rows={allocRows} cols={[
            { key: 'name', label: 'Campaign', render: r => <><b>{r.name}</b>{r.code === 'BASE' && <div className="muted" style={{ fontSize: 12 }}>Host campus baseline · near saturation</div>}</> },
            { key: 'proj_cpa', label: 'Cost / attendee', right: true, render: r => inr(r.proj_cpa) },
            { key: 'headroom', label: 'Stretch headroom', right: true, render: r => (r.headroom == null ? '–' : n(r.headroom)) },
            { key: 'cappedGain', label: 'Est. extra attendees', right: true, render: r => <><b>+{n(r.cappedGain)}</b>{r.isCapped && <div className="muted" style={{ fontSize: 11.5 }}>capped at headroom (linear +{n(r.linearGain)})</div>}</> },
          ]} />
          <div className="note" style={{ marginTop: 10 }}><Tag kind="assume" /> Assumes each campaign keeps converting at its current average cost, capped by remaining headroom to its stretch target. Real returns fall as a campaign saturates its audience, and extra attendees only count if the day still has venue capacity.</div>
        </Card>
      </div>
    </div>
  );
}
