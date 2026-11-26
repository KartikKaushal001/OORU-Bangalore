import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, Markdown, Pill } from './ui.jsx';

const SUGGESTIONS = [
  'Which campaign is getting registrations but not attendance?',
  'Why is forecast attendance below target?',
  'Which colleges have weak conversion?',
  'Where should the next ₹1 lakh go?',
  'What is overdue and who owns it?',
  'What can’t this data tell us?',
];

function Proposal({ p, onDone, toast }) {
  const [busy, setBusy] = useState(false);
  const x = p.payload;
  const go = async verb => {
    setBusy(true);
    try { const r = await api(`/actions/${p.id}/${verb}`, 'POST', {}); onDone(r, verb); } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const done = p.status === 'confirmed', gone = p.status === 'dismissed';
  return (
    <div className={'prop' + (done ? ' done' : gone ? ' gone' : '')}>
      <h4>{p.kind === 'task' ? 'Proposed task' : 'Proposed campaign change'} {done && <Pill tone="good">Confirmed</Pill>}{gone && <Pill>Dismissed</Pill>}</h4>
      {p.kind === 'task' ? (<>
        <b>{x.title}</b>
        <dl><dt>Owner</dt><dd>{x.owner_name}</dd><dt>Deadline</dt><dd>{x.due_date}</dd><dt>Campaign</dt><dd>{x.campaign_name}</dd><dt>Priority</dt><dd>{x.priority}</dd>{x.next_action && <><dt>Next step</dt><dd>{x.next_action}</dd></>}</dl>
        {x.description && <div style={{ fontSize: 12.5 }}>{x.description}</div>}
      </>) : (<>
        <b>{x.campaign_name}</b>
        <dl>{Object.entries(x.changes).map(([k, v]) => <React.Fragment key={k}><dt>{k.replace(/_/g, ' ')}</dt><dd>{x.current?.[k] !== undefined ? `${x.current[k] || '—'} → ` : ''}<b>{String(v)}</b></dd></React.Fragment>)}</dl>
        {x.reason && <div style={{ fontSize: 12.5 }}>{x.reason}</div>}
      </>)}
      {done && <div style={{ fontSize: 12.5, marginTop: 6 }}>{p.result}</div>}
      {!done && !gone && <div className="row" style={{ marginTop: 8 }}><button className="btn sm primary" disabled={busy} onClick={() => go('confirm')}>Confirm and {p.kind === 'task' ? 'create task' : 'apply'}</button><button className="btn sm" disabled={busy} onClick={() => go('dismiss')}>Dismiss</button><span className="muted" style={{ fontSize: 11.5 }}>Nothing changes until you confirm.</span></div>}
    </div>
  );
}

export default function Chat({ open, data, seed, onClose, onState, toast, go }) {
  const [msgs, setMsgs] = useState(null), [text, setText] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(null);
  const end = useRef(null), sent = useRef(null), input = useRef(null);
  const load = useCallback(() => api('/chat').then(r => setMsgs(r.messages)).catch(e => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (open) end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs, busy, open]);
  useEffect(() => { if (open) { const t = setTimeout(() => input.current?.focus(), 240); return () => clearTimeout(t); } }, [open]);

  const send = useCallback(async q => {
    const message = (q ?? text).trim();
    if (!message || busy) return;
    setText(''); setErr(null); setBusy(true);
    setMsgs(m => [...(m || []), { id: 'tmp' + Date.now(), role: 'user', content: message, meta: {}, proposals: [] }]);
    try { const r = await api('/chat', 'POST', { message }); if (r.state) onState(r.state); await load(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  }, [text, busy, load, onState]);
  useEffect(() => { if (seed && sent.current !== seed.t && msgs) { sent.current = seed.t; send(seed.q); } }, [seed, msgs, send]);

  const clear = async () => { if (window.confirm('Clear the conversation? Confirmed tasks and changes are kept.')) { await api('/chat', 'DELETE'); setMsgs([]); } };
  const ai = data.ai;
  return (
    <aside className={'chat' + (open ? ' open' : '')} aria-label="AI Growth Analyst" aria-hidden={!open}>
      <header>
        <h2><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></svg>AI Growth Analyst</h2>
        <span className={'mode' + (ai.mode === 'llm' ? '' : ' fallback')} title={ai.mode === 'llm' ? `Model: ${ai.model}` : 'Set GEMINI_API_KEY on the server to enable the full analyst'}>{ai.mode === 'llm' ? 'Live data · ' + ai.provider : 'Rule-based fallback'}</span>
        <button className="x" onClick={clear} title="Clear conversation" aria-label="Clear conversation">⟲</button>
        <button className="x" onClick={onClose} aria-label="Close">×</button>
      </header>
      <div className="msgs">
        {msgs && msgs.length === 0 && (
          <div className="note">
            I answer from this app’s current data — campaigns, colleges, creators, budgets, tasks, forecasts and the original CampusFest 2025 dataset — as of <b>{data.settings.as_of}</b>. I label evidence, assumptions and forecasts, say when the data cannot answer, and can propose tasks or campaign changes that you confirm before anything is saved.
          </div>
        )}
        {(msgs || []).map(m => (
          <div key={m.id} className={'msg ' + m.role}>
            {m.role === 'assistant' ? <Markdown text={m.content} /> : m.content}
            {m.meta?.warning && <div className="muted" style={{ fontSize: 11.5, marginTop: 6 }}>{m.meta.warning}</div>}
            {(m.proposals || []).map(p => <Proposal key={p.id} p={p} toast={toast} onDone={(r, verb) => { if (r.state) onState(r.state); load(); toast(verb === 'confirm' ? r.result : 'Proposal dismissed'); }} />)}
            {m.role === 'assistant' && m.meta?.trace?.length > 0 && (
              <details className="trace"><summary>Data used: {[...new Set(m.meta.trace.map(t => t.tool))].join(', ')}</summary>
                {m.meta.trace.map((t, i) => <code key={i}>{t.tool}({Object.keys(t.args || {}).length ? JSON.stringify(t.args) : ''}) → {t.summary}</code>)}
              </details>
            )}
          </div>
        ))}
        {busy && <div className="msg assistant"><span className="dots"><i /><i /><i /></span> <span className="muted" style={{ fontSize: 12 }}>querying live data…</span></div>}
        {err && <div className="err">{err}</div>}
        <div ref={end} />
      </div>
      {(!msgs || msgs.length < 2) && <div className="sugg">{SUGGESTIONS.map(s => <button key={s} onClick={() => send(s)}>{s}</button>)}</div>}
      <div className="composer">
        <textarea ref={input} id="analyst-input" value={text} tabIndex={open ? 0 : -1} placeholder="Ask about campaigns, colleges, costs, forecasts or tasks…" onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <button className="btn primary" disabled={busy || !text.trim()} onClick={() => send()}>Send</button>
      </div>
    </aside>
  );
}
