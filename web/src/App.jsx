import React, { useCallback, useEffect, useState } from 'react';
import { api, dlong, dshort } from './ui.jsx';
import Overview from './pages/Overview.jsx';
import Campaigns from './pages/Campaigns.jsx';
import Audience from './pages/Audience.jsx';
import Budget from './pages/Budget.jsx';
import Forecast from './pages/Forecast.jsx';
import Tasks from './pages/Tasks.jsx';
import Decisions from './pages/Decisions.jsx';
import DataPage from './pages/Data.jsx';
import Chat from './Chat.jsx';

// key, label, component, subtitle, icon
const PAGES = [
  ['overview', 'Overview', Overview, 'Funnel, targets and capacity at a glance', 'grid'],
  ['audience', 'Audience & colleges', Audience, 'Segments, campuses and creators', 'users'],
  ['budget', 'Budget & costs', Budget, 'Spend, cost per registration and per attendee', 'wallet'],
  ['forecast', 'Forecast & scenarios', Forecast, 'Base and stretch attendance, capacity', 'trend'],
  ['decisions', 'Scale / change / stop', Decisions, 'Threshold verdicts for every campaign', 'scale'],
  ['campaigns', 'Campaigns', Campaigns, 'Create, edit and log performance', 'flag'],
  ['tasks', 'Tasks', Tasks, 'Owners, deadlines and next actions', 'check'],
  ['data', 'Data & benchmarks', DataPage, 'Original dataset, provenance, reset', 'db'],
];
const GROUPS = [['Measure', ['overview', 'audience', 'budget']], ['Decide', ['forecast', 'decisions']], ['Execute', ['campaigns', 'tasks']], ['Reference', ['data']]];

const PATHS = {
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  users: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 19v-1a4 4 0 0 0-3-3.9M15.5 3.2a3.5 3.5 0 0 1 0 6.6',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v10a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-3M3 7h17a1 1 0 0 1 1 1v3M21 11h-4a2 2 0 0 0 0 4h4z',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  scale: 'M12 3v18M7 21h10M5 7h14M5 7l-3 7a3.5 3.5 0 0 0 6 0zM19 7l-3 7a3.5 3.5 0 0 0 6 0z',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  check: 'M9 11l3 3 8-8M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9',
  db: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  close: 'M6 6l12 12M18 6L6 18',
};
export const Icon = ({ name, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(() => (PAGES.some(p => p[0] === location.hash.slice(1)) ? location.hash.slice(1) : 'overview'));
  const [chatOpen, setChatOpen] = useState(false);
  const [chatSeed, setChatSeed] = useState(null);
  const [toast, setToast] = useState(null);

  const refresh = useCallback(async () => {
    try { setData(await api('/state')); setError(null); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => { location.hash = page; }, [page]);
  useEffect(() => {
    const onHash = () => { const h = location.hash.slice(1); if (PAGES.some(p => p[0] === h)) setPage(h); };
    window.addEventListener('hashchange', onHash); return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3200); return () => clearTimeout(t); }, [toast]);
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && chatOpen && !document.querySelector('.overlay')) setChatOpen(false); };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [chatOpen]);

  // every mutation returns the recomputed state, so all pages update together
  const act = useCallback(async (path, method, body, okMsg) => {
    const r = await api(path, method, body);
    if (r?.state) setData(r.state);
    if (okMsg) setToast(okMsg);
    return r;
  }, []);
  const ask = useCallback(q => { setChatSeed({ q, t: Date.now() }); setChatOpen(true); }, []);

  if (error && !data) return <div className="loading"><div><b>Could not reach the Growth Center server.</b><br />{error}<br /><button className="btn" style={{ marginTop: 10 }} onClick={refresh}>Retry</button></div></div>;
  if (!data) return <div className="loading">Loading the Growth Center…</div>;

  const byKey = Object.fromEntries(PAGES.map(p => [p[0], p]));
  const [, title, Page, sub] = byKey[page];
  const { settings, overview } = data;
  const overdue = data.tasks.filter(t => t.overdue).length;
  const attention = data.decisions.filter(d => d.verdict === 'change' || d.verdict === 'stop').length;
  const phaseText = overview.phase === 'pre' ? 'Before the festival' : overview.phase === 'post' ? 'Festival complete' : `Festival day ${overview.fest_days_done} of ${settings.capacity.length} complete`;
  const live = data.ai.mode === 'llm';

  return (
    <div className="app">
      <aside className="side">
        <div className="brand">
          <div className="logo">O</div>
          <div><b>OORU<i>’27</i></b><span>Growth Center · Bengaluru</span></div>
        </div>
        <nav className="navs" aria-label="Sections">
          {GROUPS.map(([group, keys]) => (
            <div className="navgroup" key={group}>
              <div className="navhead">{group}</div>
              {keys.map(key => (
                <button key={key} className={'nav' + (page === key ? ' on' : '')} aria-current={page === key ? 'page' : undefined} onClick={() => setPage(key)}>
                  <Icon name={byKey[key][4]} /><span>{byKey[key][1]}</span>
                  {key === 'tasks' && overdue > 0 && <span className="cnt" title={`${overdue} overdue task(s)`}>{overdue}</span>}
                  {key === 'decisions' && attention > 0 && <span className="cnt soft" title={`${attention} campaign(s) flagged change or stop`}>{attention}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <button className={'nav ai' + (chatOpen ? ' on' : '')} onClick={() => setChatOpen(o => !o)} aria-expanded={chatOpen}>
          <Icon name="spark" /><span>AI Growth Analyst</span>
          <span className={'dot' + (live ? ' live' : '')} title={live ? `Connected: ${data.ai.model}` : 'Rule-based fallback (no API key)'} />
        </button>
        <div className="foot">
          <div className="footrow"><span>As of</span><b>{dshort(settings.as_of)}</b></div>
          <div className="footrow"><span>Attendees</span><b>{overview.attended.toLocaleString('en-IN')}</b></div>
          <div className="footby">Built by <b>Kartik Kaushal</b><br />RISA Growth APM · Challenge A</div>
        </div>
      </aside>
      <div className="main">
        <div className="top">
          <h1>{title}<div className="sub">{sub}</div></h1>
          <span className="phase">{phaseText}</span>
          <label className="asof" title="Everything on screen is computed from data dated on or before this day. Tasks are overdue relative to it.">
            As of
            <input type="date" value={settings.as_of} min={settings.fest.launch} max={settings.fest.end}
              onChange={e => e.target.value && act('/settings', 'PUT', { as_of: e.target.value }, `Showing data as of ${dlong(e.target.value)}`).catch(x => setToast(x.message))} />
          </label>
        </div>
        <div className="content">
          <Page data={data} act={act} ask={ask} go={setPage} toast={setToast} />
        </div>
      </div>
      <Chat open={chatOpen} data={data} seed={chatSeed} onClose={() => setChatOpen(false)} onState={setData} toast={setToast} go={setPage} />
      <button className={'fab' + (chatOpen ? ' on' : '')} onClick={() => setChatOpen(o => !o)} aria-label={chatOpen ? 'Close the AI Growth Analyst' : 'Open the AI Growth Analyst'} title={chatOpen ? 'Close' : 'Ask the AI Growth Analyst'}>
        <Icon name={chatOpen ? 'close' : 'spark'} size={26} />
      </button>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
