import React, { useEffect, useState } from 'react';
import { Card, CapacityBars, Field, Tag, n, pct, inr } from '../ui.jsx';

export default function Forecast({ data, act, toast, ask }) {
  const [key, setKey] = useState('base');
  const f = data.forecast[key], sc = data.settings.scenarios[key], o = data.overview;
  const [draft, setDraft] = useState(null), [caps, setCaps] = useState(null);
  useEffect(() => {
    // stored show rates are fractions; the form works in whole percentages
    setDraft({ carry_over: sc.carry_over, no_show_delta_pp: sc.no_show_delta_pp || 0,
      campaigns: Object.fromEntries(Object.entries(sc.campaigns || {}).map(([id, v]) => [id, { ...v, ...(v.show_rate != null ? { show_rate: Math.round(v.show_rate * 100) } : {}) }])) });
    setCaps(data.settings.capacity.map(c => c.cap));
  }, [key, data.settings.scenarios, data.settings.capacity]);
  if (!draft || !caps) return null;
  const setC = (id, field, v) => setDraft(d => ({ ...d, campaigns: { ...d.campaigns, [id]: { ...(d.campaigns[id] || {}), [field]: v } } }));
  const save = async () => {
    try {
      const campaigns = Object.fromEntries(Object.entries(draft.campaigns).map(([id, o2]) => [id, {
        ...(o2.show_rate !== '' && o2.show_rate != null ? { show_rate: Number(o2.show_rate) / 100 } : {}),
        ...(o2.extra_regs !== '' && o2.extra_regs != null ? { extra_regs: Number(o2.extra_regs) } : {}) }]));
      await act('/settings', 'PUT', { scenarios: { [key]: { carry_over: Number(draft.carry_over), no_show_delta_pp: Number(draft.no_show_delta_pp), campaigns } }, capacity: caps.map(c => ({ cap: Number(c) })) }, 'Assumptions saved — forecast recalculated');
    } catch (e) { toast(e.message); }
  };
  const reset = async () => { try { await act('/settings', 'PUT', { scenarios: { [key]: { carry_over: key === 'base' ? 0.7 : 0.3, no_show_delta_pp: key === 'base' ? 0 : -3, campaigns: {} } } }, 'Scenario reset to defaults'); } catch (e) { toast(e.message); } };
  const t = f.totals, live = f.phase === 'live', post = f.phase === 'post';
  const showVal = id => draft.campaigns[id]?.show_rate ?? '';
  const gapText = x => (x.gap < 0 ? `${n(-x.gap)} short of target` : `${n(x.gap)} above target`);
  return (
    <div className="stack">
      <div className="grid g2">
        {['base', 'stretch'].map(k => {
          const x = data.forecast[k].totals;
          return (
            <button key={k} onClick={() => setKey(k)} className={'kpi' + (key === k ? ' hero' : '')} style={{ textAlign: 'left', cursor: 'pointer' }} aria-pressed={key === k}>
              <div className="lab">{data.forecast[k].label} <Tag kind="forecast" />{key === k ? <span>· selected</span> : <span>· click to view</span>}</div>
              <div className="val num">{n(x.forecast_unique)} <span style={{ fontSize: 14, fontWeight: 500, opacity: .8 }}>unique attendees</span></div>
              <div className="sub">
                Target {n(x.target)}{x.target_uncapped !== x.target ? ` (demand ${n(x.target_uncapped)}, capped by the venue)` : ''} · <b>{gapText(x)}</b>
                <br />Day check-ins {n(x.footfall)} of {n(x.capacity)} places ({pct(x.capacity_utilisation)}) · {inr(x.projected_cpa)} per attendee
              </div>
            </button>
          );
        })}
      </div>

      <Card title={`${f.label}: forecast by campaign`} hint={`As of ${f.as_of} · grey values are automatic, type to override`}
        right={<button className="btn sm" onClick={() => ask(`Explain the ${key} case forecast: what drives it and what would have to change to hit the target?`)}>Ask the analyst</button>}>
        <div className="tablewrap">
          <table className="fc">
            <thead><tr>
              <th>Campaign</th>
              <th className="r">Registrations<br /><Tag kind="actual" /></th>
              <th className="r">Expected extra<br /><Tag kind="assume" /></th>
              <th className="r">Show rate<br /><Tag kind="assume" /></th>
              <th className="r">Attended so far<br /><Tag kind="actual" /></th>
              {live && <th className="r">Arrival<br />pace</th>}
              <th className="r">Forecast<br /><Tag kind="forecast" /></th>
              <th className="r">Target</th>
              <th className="r">Gap</th>
            </tr></thead>
            <tbody>{f.campaigns.map(r => (
              <tr key={r.id}>
                <td><b>{r.name}</b></td>
                <td className="r">{n(r.registrations)}</td>
                <td className="r"><input type="number" min="0" aria-label={`Expected extra registrations, ${r.name}`} style={{ width: 80, textAlign: 'right' }} disabled={post} placeholder={String(r.extra_auto)} title={r.extra_basis} value={draft.campaigns[r.id]?.extra_regs ?? ''} onChange={e => setC(r.id, 'extra_regs', e.target.value)} /></td>
                <td className="r" style={{ whiteSpace: 'nowrap' }}><input type="number" min="0" max="100" aria-label={`Show rate percent, ${r.name}`} style={{ width: 62, textAlign: 'right' }} disabled={post} placeholder={String(Math.round(r.show_rate * 100))} title={r.show_basis} value={showVal(r.id)} onChange={e => setC(r.id, 'show_rate', e.target.value)} /> %</td>
                <td className="r">{n(r.attended)}</td>
                {live && <td className={'r ' + (r.pace < 0.8 ? 'bad' : r.pace < 0.95 ? 'warn' : 'good')}>{pct(r.pace)}</td>}
                <td className="r"><b>{n(r.forecast)}</b></td>
                <td className="r muted">{n(r.target)}</td>
                <td className={'r ' + (r.forecast - r.target < 0 ? 'bad' : 'good')}>{r.forecast - r.target < 0 ? '−' : '+'}{n(Math.abs(r.forecast - r.target))}</td>
              </tr>))}</tbody>
            <tfoot><tr>
              <td>Total</td><td className="r">{n(t.registrations)}</td><td className="r">{n(t.extra_regs)}</td><td /><td className="r">{n(t.attended_actual)}</td>{live && <td />}
              <td className="r">{n(t.forecast_unique)}</td><td className="r">{n(t.target_uncapped)}</td><td className="r">{t.forecast_unique - t.target_uncapped < 0 ? '−' : '+'}{n(Math.abs(t.forecast_unique - t.target_uncapped))}</td>
            </tr></tfoot>
          </table>
        </div>
        {t.turned_away_at_cap > 0 && <div className="err" style={{ marginTop: 12 }}>Demand is above the venue cap: about {n(t.turned_away_at_cap)} would-be attendees cannot be admitted. The forecast is capped, not the demand.</div>}
        {t.target_uncapped !== t.target && <div className="note" style={{ marginTop: 12 }}>Campaign targets add up to {n(t.target_uncapped)} people who would turn up. The venue’s day caps admit {n(t.target)}, which is the target shown at the top.</div>}
        <div className="row" style={{ marginTop: 14 }}><button className="btn primary" onClick={save}>Save assumptions</button><button className="btn" onClick={reset}>Reset this scenario</button><span className="muted" style={{ fontSize: 12 }}>Saved assumptions persist and feed the dashboard and the analyst.</span></div>
      </Card>

      <div className="grid g2">
        <Card title="Scenario assumptions" hint="Apply to the selected scenario">
          <div className="form" style={{ gridTemplateColumns: '1fr' }}>
            <Field label={`No-show adjustment: ${draft.no_show_delta_pp > 0 ? '+' : ''}${draft.no_show_delta_pp} percentage points`} help="Added to every campaign’s no-show rate. Positive means more people stay home.">
              <input id="fc-noshow" type="range" min="-15" max="15" step="1" value={draft.no_show_delta_pp} onChange={e => setDraft(d => ({ ...d, no_show_delta_pp: Number(e.target.value) }))} />
            </Field>
            <Field label={`Arrival-gap carry-over: ${Math.round(draft.carry_over * 100)}%`} help="During the festival: how much of a campaign’s arrival shortfall so far is assumed to repeat on the remaining days.">
              <input id="fc-carry" type="range" min="0" max="1" step="0.05" value={draft.carry_over} onChange={e => setDraft(d => ({ ...d, carry_over: Number(e.target.value) }))} />
            </Field>
          </div>
          <h3 style={{ margin: '16px 0 8px' }}>Venue capacity, passes per day <Tag kind="assume" /></h3>
          <div className="form form3">
            {data.settings.capacity.map((d, i) => <Field key={d.date} label={d.label}><input type="number" min="1" value={caps[i]} onChange={e => setCaps(c => c.map((v, j) => (j === i ? e.target.value : v)))} /></Field>)}
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>Capacity applies to both scenarios. Press “Save assumptions” above to apply changes.</div>
        </Card>
        <Card title="Capacity check" hint="Day check-ins against the venue cap"><CapacityBars days={f.days} /></Card>
      </div>

      <Card title="How this forecast is calculated">
        <div className="defs">
          <div><b>Before the festival</b>Forecast attendees = (registrations to date + expected extra registrations) × show rate. Expected extra defaults to the last-7-day daily average × days left until registration closes.</div>
          <div><b>During the festival</b>Forecast = verified attendees so far + remaining registrants × show rate, scaled down by the observed arrival shortfall × carry-over. Arrival pace = actual ÷ expected arrivals by now.</div>
          <div><b>Capacity</b>Each day’s check-ins = Σ campaign forecast × share of its attendees present that day. If a day exceeds its cap the excess is turned away and unique attendees fall.</div>
        </div>
        <div className="note" style={{ marginTop: 14 }}>
          <Tag kind="actual" /> registrations and verified gate scans. <Tag kind="assume" /> show rates (base uses plan rates, stretch uses stretch-plan rates, or your override), arrival mix by day, venue caps. <Tag kind="forecast" /> everything derived from them.
          {' '}Right now: {n(o.registrations)} registrations and {n(o.attended)} verified attendees as of {f.as_of}.
        </div>
      </Card>
    </div>
  );
}
