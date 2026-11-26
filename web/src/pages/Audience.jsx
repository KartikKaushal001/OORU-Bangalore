import React, { useState } from 'react';
import { Card, DataTable, Pill, Tag, Bar, n, pct, paceTone } from '../ui.jsx';

// Partner-campus zones, nearest to the host campus first. The host campus and people with no campus recorded are shown separately.
const ZONE_ORDER = ['Host campus', 'South', 'Central', 'West', 'East', 'North', '(not captured)'];
const ZONE_LABEL = { 'Host campus': 'Host campus', '(not captured)': 'No campus recorded' };

export default function Audience({ data, act, toast, ask }) {
  const [tab, setTab] = useState('segments');
  const [zone, setZone] = useState(''), [q, setQ] = useState(''), [campaign, setCampaign] = useState('');
  const live = data.overview.phase !== 'pre';
  const { segment, college, creator, zone: zones } = data.breakdowns;
  const colleges = college.filter(c => (!zone || c.zone === zone) && (!q || (c.name || '').toLowerCase().includes(q.toLowerCase())));
  const creators = creator.filter(c => (!zone || c.zone === zone) && (!q || `${c.ref_code} ${c.college_name}`.toLowerCase().includes(q.toLowerCase())));
  const paceCell = r => <div className="row" style={{ flexWrap: 'nowrap', justifyContent: 'flex-end' }}><Bar value={Math.min(r.show_pace || 0, 1.2)} max={1.2} mark={1} tone={{ good: 'g', warn: 'w', bad: 'b', mute: '' }[paceTone(r.show_pace)]} /><span className={'num ' + paceTone(r.show_pace)} style={{ width: 40 }}>{pct(r.show_pace)}</span></div>;
  const setPriority = async (c, p) => { try { await act(`/colleges/${c.key}`, 'PUT', { priority: p }, `${c.name} marked ${p} priority`); } catch (e) { toast(e.message); } };
  return (
    <div className="stack">
      <div className="grid gauto">
        {ZONE_ORDER.map(k => zones.find(z => z.key === k)).filter(Boolean).map(z => (
          <div className="kpi" key={z.key}>
            <div className="lab">{ZONE_LABEL[z.key] || `${z.key} zone`}</div>
            <div className="val num">{n(z.attended)}<span className="muted" style={{ fontSize: 13, fontWeight: 500 }}> attended</span></div>
            <div className="sub">{n(z.registrations)} registered · {pct(z.confirm_rate)} confirmed<br />Arrivals <b className={paceTone(z.show_pace)}>{pct(z.show_pace)}</b> of plan ({n(z.expected_attendees_to_date)} expected by now)</div>
          </div>
        ))}
      </div>
      <Card>
        <div className="tabs">
          {[['segments', 'Audience segments'], ['colleges', `Colleges (${college.length})`], ['creators', `Creators (${creator.length})`]].map(([k, l]) => <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{l}</button>)}
          <span className="spacer" />
          <button className="btn sm" style={{ marginBottom: 6 }} onClick={() => ask(tab === 'creators' ? 'Which creators generate registrations that actually turn into attendees, and which do not?' : 'Which colleges should we prioritise for the remaining festival days, and why?')}>Ask the analyst</button>
        </div>
        {tab !== 'segments' && (
          <div className="filters">
            <input placeholder={tab === 'colleges' ? 'Search colleges' : 'Search referral code or college'} value={q} onChange={e => setQ(e.target.value)} />
            <select value={zone} onChange={e => setZone(e.target.value)}><option value="">All zones</option>{['South', 'Central', 'West', 'East', 'North'].map(z => <option key={z}>{z}</option>)}</select>
          </div>
        )}
        {tab === 'segments' && (<>
          <DataTable rows={segment} cols={[
            { key: 'name', label: 'Segment', render: r => <><b>{r.name}</b><div className="muted" style={{ fontSize: 12, maxWidth: 380 }}>{r.description}</div></> },
            { key: 'addressable_est', label: 'Addressable', right: true, render: r => <>{n(r.addressable_est)} <Tag kind="assume" /></> },
            { key: 'reachable_est', label: 'Reachable', right: true, render: r => n(r.reachable_est) },
            { key: 'registrations', label: 'Registered', right: true, render: r => <>{n(r.registrations)}<div className="muted" style={{ fontSize: 12 }}>{pct(r.registrations / r.reachable_est, 1)} of reachable</div></> },
            { key: 'confirm_rate', label: 'Confirmed', right: true, render: r => pct(r.confirm_rate) },
            { key: 'attended', label: 'Attended', right: true, render: r => <b>{n(r.attended)}</b> },
            { key: 'expected_attendees_to_date', label: 'Expected by now', right: true, render: r => n(r.expected_attendees_to_date) },
            { key: 'show_pace', label: 'Arrivals vs plan', right: true, render: paceCell },
          ]} />
          <div className="note" style={{ marginTop: 10 }}>Addressable and reachable sizes are planning assumptions (basis in the README). Each registrant is counted once, in one segment, so segments add up without double counting.</div>
        </>)}
        {tab === 'colleges' && (
          <div className="scroll">
            <DataTable rows={colleges} initialSort={{ key: 'attended', dir: 'desc' }} empty="No college matches these filters." cols={[
              { key: 'name', label: 'College', render: r => <><b>{r.name}</b>{r.is_hub ? <> <Pill tone="info">Hub</Pill></> : null}<div className="muted" style={{ fontSize: 12 }}>{r.zone || '—'}{r.distance_km != null ? ` · ~${r.distance_km} km` : ''}{r.enrolment_est ? ` · ${n(r.enrolment_est)} students (${r.enrolment_basis})` : ''}</div></> },
              { key: 'registrations', label: 'Registered', right: true, render: r => n(r.registrations) },
              { key: 'regs_per_1000_students', label: 'Per 1,000 students', right: true, render: r => (r.regs_per_1000_students == null ? '–' : r.regs_per_1000_students.toFixed(0)) },
              { key: 'confirm_rate', label: 'Confirmed', right: true, render: r => pct(r.confirm_rate) },
              { key: 'attended', label: 'Attended', right: true, render: r => <b>{n(r.attended)}</b> },
              { key: 'expected_attendees_to_date', label: 'Expected by now', right: true, render: r => n(r.expected_attendees_to_date) },
              { key: 'show_pace', label: 'Arrivals vs plan', right: true, render: paceCell },
              { key: 'priority', label: 'Priority', render: r => (r.key && r.key !== '(not captured)' ? <select value={r.priority || 'normal'} onClick={e => e.stopPropagation()} onChange={e => setPriority(r, e.target.value)} style={{ width: 96 }}><option>high</option><option>normal</option><option>low</option></select> : null) },
            ]} />
          </div>
        )}
        {tab === 'creators' && (<>
          <div className="scroll">
            <DataTable rows={creators} initialSort={{ key: 'attended', dir: 'desc' }} empty="No creator matches these filters." cols={[
              { key: 'ref_code', label: 'Referral code', render: r => <><b>{r.ref_code}</b>{r.status === 'inactive' ? <> <Pill tone="warn">inactive</Pill></> : null}<div className="muted" style={{ fontSize: 12 }}>{r.college_name} · {r.zone} · {r.follower_band} followers</div></> },
              { key: 'registrations', label: 'Registered', right: true, render: r => n(r.registrations) },
              { key: 'confirm_rate', label: 'Confirmed', right: true, render: r => pct(r.confirm_rate) },
              { key: 'attended', label: 'Verified attendees', right: true, render: r => <b>{n(r.attended)}</b> },
              { key: 'expected_attendees_to_date', label: 'Expected by now', right: true, render: r => n(r.expected_attendees_to_date) },
              { key: 'show_pace', label: 'Arrivals vs plan', right: true, render: paceCell },
              { key: 'bounty', label: 'Bounty due', right: true, sort: r => r.attended, render: r => '₹' + n(r.attended * 40) },
            ]} />
          </div>
          <div className="note" style={{ marginTop: 10 }}>Creators are pseudonymous: the app stores a handle and referral code, never a personal profile. The bounty is ₹40 per verified attendee, so a creator is paid for people who show up, not for registrations. {!live && 'Verified attendees appear once the festival opens.'}</div>
        </>)}
      </Card>
    </div>
  );
}
