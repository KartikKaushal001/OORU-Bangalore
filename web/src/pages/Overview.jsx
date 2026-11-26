import React from 'react';
import { Card, Kpi, Funnel, LineChart, CapacityBars, DataTable, Bar, Pill, VerdictPill, Tag, n, pct, inr, dshort, paceTone } from '../ui.jsx';

export default function Overview({ data, ask, go }) {
  const { overview: o, campaigns, trend, decisions, tasks, breakdowns, settings } = data;
  const fb = o.forecast_base, fs = o.forecast_stretch;
  const verdict = Object.fromEntries(decisions.map(d => [d.campaign_id, d]));
  const live = o.phase !== 'pre';
  const overdue = tasks.filter(t => t.overdue);
  const attention = [
    ...decisions.filter(d => d.verdict === 'change' || d.verdict === 'stop').map(d => ({ tone: d.verdict === 'stop' ? 'bad' : 'warn', text: `${d.name}: ${d.reasons[0]}`, q: `Diagnose ${d.name}: why is it underperforming and what should we do?` })),
    ...decisions.filter(d => d.stalled).map(d => ({ tone: 'warn', text: `${d.name} looks stalled (overdue tasks while behind plan).`, q: `What is blocking ${d.name}?` })),
    ...(fb.gap < 0 ? [{ tone: 'bad', text: `Base forecast is ${n(-fb.gap)} attendees short of target (${pct(fb.pct_of_target)}).`, q: 'Why is forecast attendance below target, and what would close the gap?' }] : []),
    ...o.days.filter(d => d.over > 0).map(d => ({ tone: 'bad', text: `${d.label}: demand is over the venue cap by ${n(d.over)}.`, q: `What should we do about capacity on ${d.label}?` })),
  ];
  const weakColleges = breakdowns.college.filter(c => c.registrations >= 80 && c.show_pace != null && c.key !== 'HOST').sort((a, b) => a.show_pace - b.show_pace).slice(0, 5);
  const topColleges = [...breakdowns.college].filter(c => c.key !== '(not captured)').sort((a, b) => b.attended - a.attended).slice(0, 5);
  const festStart = trend.findIndex(t => t.date === settings.fest.start);

  return (
    <div className="stack">
      <div className="grid g4">
        <Kpi hero label="Actual attendees" tag="actual" value={n(o.attended)}
          sub={live ? <>{pct(o.show_pace)} of the {n(o.expected_attendees_to_date)} expected by now · target {n(o.target_attendees)}</> : <>Festival not started · target {n(o.target_attendees)}</>} />
        <Kpi label="Forecast final attendees" tag="forecast" value={n(fb.forecast_unique)}
          sub={<><b className={fb.gap < 0 ? 'bad' : 'good'}>{fb.gap < 0 ? '−' : '+'}{n(Math.abs(fb.gap))}</b> vs base target · stretch case {n(fs.forecast_unique)} of {n(fs.target)}</>} />
        <Kpi label="Registrations" tag="actual" value={n(o.registrations)}
          sub={<>{pct(o.registrations / o.target_registrations)} of {n(o.target_registrations)} target · {pct(o.confirm_rate)} confirmed</>} />
        <Kpi label={live ? 'No-show rate so far' : 'Confirmation rate'} tag={live ? 'actual' : 'actual'} value={live ? pct(o.no_show_rate_of_due) : pct(o.confirm_rate)}
          sub={live ? <>of registrants whose planned arrival day has passed (estimate)</> : <>{n(o.confirmed)} of {n(o.registrations)} registrants confirmed their pass</>} />
        <Kpi label="Campaign reach" value={n(o.reach_unique_est)} sub={<>est. unique people · {n(o.reach_summed)} summed across campaigns × {o.reach_dedup_factor} overlap factor <Tag kind="assume" /></>} />
        <Kpi label="Landing-page visits" value={n(o.visits)} sub={<>{pct(o.reg_conv_of_visits, 1)} of visits became registrations</>} />
        <Kpi label="Cost per actual attendee" value={inr(fb.projected_cpa)} sub={<>projected (budget ÷ forecast) <Tag kind="forecast" /> · {inr(o.cpa)} on attendance to date</>} />
        <Kpi label="Budget used" value={pct(o.budget_used)} sub={<>{inr(o.spend)} of {inr(o.budget)} · {inr(o.cpr)} per registration</>} />
      </div>

      <div className="grid g32">
        <Card title="Attendance funnel" hint="Reach → interest → registrations → confirmed → actual attendance"
          right={<button className="btn sm" onClick={() => ask('Where is the biggest bottleneck in the attendance funnel right now?')}>Ask the analyst</button>}>
          <Funnel steps={[
            { label: 'Reach', sub: 'est. unique people', value: o.reach_unique_est, target: Math.round(o.target_reach * o.reach_dedup_factor) },
            { label: 'Interest', sub: 'landing-page visits', value: o.visits, conv: pct(o.visits / o.reach_unique_est, 1), convLabel: 'visits per person reached (visits can repeat)' },
            { label: 'Registrations', sub: 'unique registrants', value: o.registrations, target: o.target_registrations, conv: pct(o.reg_conv_of_reach, 1), convLabel: 'of reach registered · ' + pct(o.reg_conv_of_visits, 1) + ' of visits' },
            { label: 'Confirmed', sub: 'passes re-confirmed', value: o.confirmed, conv: pct(o.confirm_rate), convLabel: 'of registrants confirmed' },
            { label: 'Actual attendees', sub: live ? 'verified at the gate, to date' : 'none yet', value: o.attended, target: o.target_attendees, color: 'var(--terra)', conv: pct(o.att_conv_of_regs), convLabel: live ? `of registrations so far · ${pct(o.show_rate_of_due)} of those due by now` : 'festival not started' },
          ]} />
          <div className="legend" style={{ marginTop: 12 }}><span><i style={{ background: 'var(--terra)', width: 2, height: 12 }} />Target marker</span><span className="muted">Bar lengths use a square-root scale so the bottom of the funnel stays readable.</span></div>
        </Card>
        <Card title="Needs attention" hint={`${attention.length + overdue.length} item(s)`}>
          {attention.length + overdue.length === 0 && <div className="empty">Nothing is off plan right now.</div>}
          <div className="stack" style={{ gap: 8 }}>
            {attention.map((a, i) => (
              <div key={i} className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                <Pill tone={a.tone}>{a.tone === 'bad' ? 'Risk' : 'Watch'}</Pill>
                <span style={{ flex: 1, fontSize: 13 }}>{a.text}</span>
                <button className="btn sm ghost" onClick={() => ask(a.q)}>Diagnose</button>
              </div>
            ))}
            {overdue.slice(0, 4).map(t => (
              <div key={t.id} className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                <Pill tone="bad">Overdue {t.days_overdue}d</Pill>
                <span style={{ flex: 1, fontSize: 13 }}>{t.title} <span className="muted">· {t.owner_name}</span></span>
                <button className="btn sm ghost" onClick={() => go('tasks')}>Open</button>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid g32">
        <Card title="Registrations and attendance over time" hint="Cumulative, all campaigns">
          <LineChart xLabels={trend.map(t => dshort(t.date))}
            markers={festStart >= 0 ? [{ index: festStart, label: 'Festival opens' }] : []}
            series={[
              { name: 'Planned registrations (pace curve from CampusFest 2025)', color: '#a39b87', dash: '5 4', width: 1.8, data: trend.map(t => t.expected_registrations) },
              { name: 'Registrations', color: '#26332f', data: trend.map(t => t.registrations) },
              { name: 'Confirmed', color: '#426f5b', width: 1.8, data: trend.map(t => t.confirmed) },
              { name: 'Actual attendees', color: '#c77755', width: 3, data: trend.map(t => (t.date >= settings.fest.start ? t.attended : null)) },
            ]} />
          <div className="legend"><span><i style={{ background: '#26332f' }} />Registrations</span><span><i style={{ background: '#a39b87' }} />Plan pace</span><span><i style={{ background: '#426f5b' }} />Confirmed</span><span><i style={{ background: '#c77755' }} />Actual attendees</span></div>
        </Card>
        <Card title="Capacity by festival day" hint="Admissions vs venue cap">
          <CapacityBars days={o.days} />
          <div className="note" style={{ marginTop: 12 }}>Footfall {n(fb.footfall)} of {n(fb.capacity)} passes ({pct(fb.capacity_utilisation)}). Caps are venue assumptions; edit them under Forecast &amp; scenarios.</div>
        </Card>
      </div>

      <Card title="Campaign performance" hint="Target vs actual · click a campaign to manage it" right={<button className="btn sm" onClick={() => go('campaigns')}>All campaigns</button>}>
        <div style={{ overflowX: 'auto' }}>
          <DataTable onRow={() => go('campaigns')} rows={campaigns} cols={[
            { key: 'name', label: 'Campaign', render: r => <><b>{r.name}</b><div className="muted" style={{ fontSize: 12 }}>{r.owner_name}</div></> },
            { key: 'registrations', label: 'Registrations', right: true, render: r => <>{n(r.registrations)}<span className="muted"> / {n(r.target_registrations)}</span></> },
            { key: 'reg_pace', label: 'Reg. pace', right: true, render: r => <span className={paceTone(r.reg_pace)}>{pct(r.reg_pace)}</span> },
            { key: 'confirm_rate', label: 'Confirmed', right: true, render: r => pct(r.confirm_rate) },
            { key: 'attended', label: 'Attended', right: true, render: r => <>{n(r.attended)}<span className="muted"> / {n(r.expected_attendees_to_date)} due</span></> },
            { key: 'show_pace', label: 'Arrivals vs plan', render: r => <div className="row" style={{ flexWrap: 'nowrap' }}><Bar value={Math.min(r.show_pace || 0, 1.2)} max={1.2} mark={1} tone={{ good: 'g', warn: 'w', bad: 'b', mute: '' }[paceTone(r.show_pace)]} /><span className={'num ' + paceTone(r.show_pace)} style={{ width: 42, textAlign: 'right' }}>{pct(r.show_pace)}</span></div>, sort: r => r.show_pace },
            { key: 'fc', label: 'Forecast / target', right: true, sort: r => verdict[r.id]?.forecast_attendees, render: r => <>{n(verdict[r.id]?.forecast_attendees)}<span className="muted"> / {n(r.target_attendees)}</span></> },
            { key: 'cpa', label: 'Cost / attendee', right: true, sort: r => r.budget / (verdict[r.id]?.forecast_attendees || 1), render: r => inr(r.budget / (verdict[r.id]?.forecast_attendees || NaN)) },
            { key: 'verdict', label: 'Verdict', sort: r => verdict[r.id]?.verdict, render: r => <VerdictPill v={verdict[r.id]?.verdict} /> },
          ]} />
        </div>
      </Card>

      <Card title="How to read these numbers">
        <div className="defs">
          <div><b>Actual attendees</b>People verified at the gate, each counted once however many days they come. This is the number the festival is judged on.</div>
          <div><b>Expected by now</b>Registrations × the campaign’s planned show rate × the share of its arrivals planned up to the as-of day. Arrivals vs plan = actual ÷ expected by now.</div>
          <div><b>Registration pace</b>Registrations ÷ what the plan curve expects by this date. The curve’s shape comes from when CampusFest 2025 registrations arrived.</div>
          <div><b>Cost per actual attendee</b>Spend ÷ verified attendees. “To date” is partial while the festival runs; “projected” divides the whole budget by forecast attendees.</div>
          <div><b>No-show rate so far</b>1 − attended ÷ registrants whose planned arrival day has passed. An estimate, because arrival days come from the plan.</div>
          <div><b>Day check-ins and capacity</b>Every admission on a day, including people returning. The venue caps check-ins per day, so this, not unique attendees, is what fills it.</div>
        </div>
      </Card>

      <div className="grid g2">
        <Card title="Colleges sending the most attendees" right={<button className="btn sm" onClick={() => go('audience')}>All colleges</button>}>
          <DataTable rows={topColleges} cols={[
            { key: 'name', label: 'College', render: r => <>{r.name} <span className="muted">· {r.zone}</span></> },
            { key: 'registrations', label: 'Registered', right: true, render: r => n(r.registrations) },
            { key: 'attended', label: 'Attended', right: true, render: r => <b>{n(r.attended)}</b> },
            { key: 'show_pace', label: 'vs plan', right: true, render: r => <span className={paceTone(r.show_pace)}>{pct(r.show_pace)}</span> },
          ]} />
        </Card>
        <Card title="Registered but not arriving" hint="80+ registrations, weakest arrival pace">
          <DataTable rows={weakColleges} empty={live ? 'No college is far behind plan.' : 'Arrival data starts when the festival opens.'} cols={[
            { key: 'name', label: 'College', render: r => <>{r.name} <span className="muted">· {r.zone}, {r.distance_km} km</span></> },
            { key: 'registrations', label: 'Registered', right: true, render: r => n(r.registrations) },
            { key: 'confirm_rate', label: 'Confirmed', right: true, render: r => pct(r.confirm_rate) },
            { key: 'attended', label: 'Attended', right: true, render: r => <>{n(r.attended)}<span className="muted"> / {n(r.expected_attendees_to_date)}</span></> },
            { key: 'show_pace', label: 'vs plan', right: true, render: r => <span className={paceTone(r.show_pace)}>{pct(r.show_pace)}</span> },
          ]} />
        </Card>
      </div>
    </div>
  );
}
