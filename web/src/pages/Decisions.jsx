import React, { useState } from 'react';
import { Card, Field, Pill, VerdictPill, n, pct } from '../ui.jsx';
import { TaskForm } from './Tasks.jsx';

const NEXT = {
  scale: 'Put more behind it: more supporter passes, more campuses, or move unspent budget here.',
  change: 'Keep the campaign, change the mechanic: registrations are not becoming attendance, or pace is behind.',
  stop: 'Stop spending and release the remaining budget to a campaign that is converting.',
  hold: 'On plan. Keep running and re-check at the next review.',
};
const TH = [['scale_reg_pace', 'Scale when registration pace ≥', true], ['change_reg_pace', 'Change when registration pace <', true], ['stop_reg_pace', 'Stop when registration pace <', true],
  ['change_show_pace', 'Change when arrivals vs plan <', true], ['stop_cpa_multiple', 'Stop needs cost per attendee > plan ×', false], ['stalled_days', 'Stalled after days without entries', false]];

export default function Decisions({ data, act, toast, ask }) {
  const [th, setTh] = useState(() => ({ ...data.settings.thresholds }));
  const [task, setTask] = useState(null);
  const saveTh = async () => { try { await act('/settings', 'PUT', { thresholds: th }, 'Thresholds saved — verdicts recalculated'); } catch (e) { toast(e.message); } };
  const accept = async d => { try { await act(`/campaigns/${d.campaign_id}`, 'PUT', { decision: d.verdict }, `${d.name}: decision recorded as ${d.verdict}`); } catch (e) { toast(e.message); } };
  const counts = v => data.decisions.filter(d => d.verdict === v).length;
  return (
    <div className="stack">
      <div className="grid g4">
        {[['scale', 'good'], ['change', 'warn'], ['stop', 'bad'], ['hold', '']].map(([v, tone]) => (
          <div className="kpi" key={v}><div className="lab">{v}</div><div className={'val num ' + tone}>{counts(v)}</div><div className="sub">{data.decisions.filter(d => d.verdict === v).map(d => d.name).join(', ') || '—'}</div></div>
        ))}
      </div>
      <div className="grid g21">
        <div className="stack">
          {data.decisions.map(d => (
            <section key={d.campaign_id} className={'card verdict ' + d.verdict}>
              <header>
                <h2>{d.name}</h2>
                <VerdictPill v={d.verdict} />{d.stalled && <Pill tone="warn">Stalled</Pill>}
                {d.accepted_decision ? <Pill tone="lime">Decision recorded: {d.accepted_decision}</Pill> : null}
              </header>
              <div style={{ fontSize: 13.5, marginBottom: 8 }}>{d.reasons.join(' ')}</div>
              {d.signals.map(s => <div className="sig" key={s.label}><b>{s.label}:</b> {s.text}</div>)}
              <div className="muted" style={{ fontSize: 12.5, margin: '8px 0' }}>{NEXT[d.verdict] || ''} Forecast {n(d.forecast_attendees)} vs target {n(d.target_attendees)} · owner {d.owner_name} · live {d.days_live} days.</div>
              <div className="row">
                {d.verdict !== 'none' && d.accepted_decision !== d.verdict && <button className="btn sm primary" onClick={() => accept(d)}>Record “{d.verdict}” decision</button>}
                <button className="btn sm" onClick={() => setTask({ campaign_id: d.campaign_id, title: `${d.verdict[0].toUpperCase() + d.verdict.slice(1)}: ${d.name}`, description: d.reasons.join(' '), priority: d.verdict === 'hold' ? 'medium' : 'high' })}>Create task</button>
                <button className="btn sm ghost" onClick={() => ask(`Diagnose ${d.name}. The rule engine says "${d.verdict}". Do you agree, what is the evidence, and what specific action should we take?`)}>Ask the analyst why</button>
              </div>
            </section>
          ))}
        </div>
        <Card title="Thresholds" hint="Edit and save: verdicts update">
          <div className="form" style={{ gridTemplateColumns: '1fr' }}>
            {TH.map(([k, label, isPct]) => (
              <Field key={k} label={label} help={isPct ? `Currently ${pct(th[k])}` : ''}>
                <input type="number" step={isPct ? 0.01 : 1} min="0" value={th[k]} onChange={e => setTh(v => ({ ...v, [k]: e.target.value }))} />
              </Field>
            ))}
          </div>
          <button className="btn primary" style={{ marginTop: 12 }} onClick={saveTh}>Save thresholds</button>
          <div className="note" style={{ marginTop: 12 }}>
            <b>How verdicts are made.</b> Registration pace compares registrations with the plan curve (the shape of CampusFest 2025 registrations applied to each campaign’s window). Arrivals vs plan compares verified attendees with those expected by the as-of day. A verdict is a prompt for a human decision, not an automatic action.
          </div>
        </Card>
      </div>
      {task && <TaskForm data={data} preset={task} act={act} onClose={() => setTask(null)} />}
    </div>
  );
}
