import React, { useEffect, useMemo, useState } from 'react';

// ---------- api ----------
export async function api(path, method = 'GET', body) {
  const res = await fetch('/api' + path, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON response */ }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}

// ---------- formatting ----------
export const n = v => (v == null || Number.isNaN(v) ? '–' : Math.round(v).toLocaleString('en-IN'));
export const pct = (v, d = 0) => (v == null || Number.isNaN(v) ? '–' : (v * 100).toFixed(d) + '%');
export const inr = v => {
  if (v == null || Number.isNaN(v)) return '–';
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(a >= 1e6 ? 1 : 2)}L`;
  return `${s}₹${Math.round(a).toLocaleString('en-IN')}`;
};
export const dshort = d => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '–');
export const dlong = d => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '–');
export const paceTone = v => (v == null ? 'mute' : v >= 0.95 ? 'good' : v >= 0.8 ? 'warn' : 'bad');
export const TYPES = ['Campus Talent League', 'Headliner Promotion', 'Carnival', 'Prize Pool Challenge', 'Campus Creator Relay', 'Other'];
export const STATUSES = ['planned', 'active', 'paused', 'stopped', 'completed'];
export const TASK_STATUS = { todo: 'To do', in_progress: 'In progress', blocked: 'Blocked', done: 'Done' };

// ---------- small components ----------
export const Tag = ({ kind }) => {
  const m = { actual: ['t-actual', 'Actual'], forecast: ['t-forecast', 'Forecast'], assume: ['t-assume', 'Assumption'], simulated: ['t-sim', 'Simulated'], user: ['t-user', 'User-entered'], ai: ['t-user', 'AI · confirmed'], original: ['t-orig', 'Original data'] }[kind] || ['t-orig', kind];
  return <span className={'tag ' + m[0]}>{m[1]}</span>;
};
export const Pill = ({ tone = 'mute', children }) => <span className={'pill p-' + tone}>{children}</span>;
export const VerdictPill = ({ v }) => {
  const m = { scale: ['good', 'Scale'], change: ['warn', 'Change'], stop: ['bad', 'Stop'], hold: ['mute', 'Hold'], none: ['mute', '—'] }[v] || ['mute', v || '—'];
  return <Pill tone={m[0]}>{m[1]}</Pill>;
};
export const StatusPill = ({ s }) => <Pill tone={{ active: 'good', planned: 'info', paused: 'warn', stopped: 'bad', completed: 'mute' }[s] || 'mute'}>{s}</Pill>;
export const Card = ({ title, hint, right, children, className = '' }) => (
  <section className={'card ' + className}>
    {(title || right) && <header><h2>{title}</h2>{hint && <span className="hint">{hint}</span>}{right}</header>}
    {children}
  </section>
);
export const Kpi = ({ label, value, sub, tag, hero }) => (
  <div className={'kpi' + (hero ? ' hero' : '')}>
    <div className="lab">{label}{tag && <Tag kind={tag} />}</div>
    <div className="val num">{value}</div>
    {sub && <div className="sub">{sub}</div>}
  </div>
);
export const Bar = ({ value, max = 1, tone = '', mark }) => (
  <div className="bar" title={pct(value / (max || 1))}>
    <i className={tone} style={{ width: Math.max(0, Math.min(100, (value / (max || 1)) * 100)) + '%' }} />
    {mark != null && <em style={{ left: Math.min(100, (mark / (max || 1)) * 100) + '%' }} />}
  </div>
);
export const Field = ({ label, help, children, full }) => (
  <div className={'field' + (full ? ' full' : '')}><label>{label}</label>{children}{help && <span className="help">{help}</span>}</div>
);
export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => { const h = e => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <div className="overlay" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <header><h2>{title}</h2><button className="x" onClick={onClose} aria-label="Close">×</button></header>
        <div className="body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}
export const Empty = ({ children }) => <div className="empty">{children}</div>;

// Sortable table. cols: [{ key, label, right, render, sort }]
export function DataTable({ cols, rows, onRow, initialSort, empty = 'Nothing to show yet.', foot }) {
  const [sort, setSort] = useState(initialSort || null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = cols.find(c => c.key === sort.key), f = col?.sort || (r => r[sort.key]);
    return [...rows].sort((a, b) => {
      const x = f(a), y = f(b);
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * (sort.dir === 'asc' ? 1 : -1);
    });
  }, [rows, sort, cols]);
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <table>
      <thead><tr>{cols.map(c => (
        <th key={c.key} className={(c.right ? 'r ' : '') + (c.nosort ? '' : 's')} onClick={() => !c.nosort && setSort(s => ({ key: c.key, dir: s?.key === c.key && s.dir === 'desc' ? 'asc' : 'desc' }))}>
          {c.label}{sort?.key === c.key ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : ''}
        </th>))}</tr></thead>
      <tbody>{sorted.map((r, i) => (
        <tr key={r.id ?? r.key ?? i} className={onRow ? 'click' : ''} onClick={onRow ? () => onRow(r) : undefined}>
          {cols.map(c => <td key={c.key} className={(c.right ? 'r num' : '')}>{c.render ? c.render(r) : r[c.key]}</td>)}
        </tr>))}</tbody>
      {foot && <tfoot>{foot}</tfoot>}
    </table>
  );
}

// ---------- charts (plain SVG, computed from props) ----------
export function LineChart({ series, height = 230, xLabels, yFormat = n, markers = [] }) {
  const W = 760, H = height, pad = { l: 52, r: 14, t: 12, b: 26 };
  const len = Math.max(...series.map(s => s.data.length), 2);
  const max = Math.max(1, ...series.flatMap(s => s.data.filter(v => v != null))) * 1.08;
  const x = i => pad.l + (i / (len - 1)) * (W - pad.l - pad.r), y = v => H - pad.b - (v / max) * (H - pad.t - pad.b);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(t => t * max);
  const step = Math.max(1, Math.ceil(len / 7));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Trend chart">
      {ticks.map((t, i) => <g key={i}><line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e6dece" /><text x={pad.l - 8} y={y(t) + 4} fontSize="11.5" textAnchor="end" fill="#6b756f">{yFormat(t)}</text></g>)}
      {xLabels && xLabels.map((l, i) => (i % step === 0 || i === len - 1) && <text key={i} x={x(i)} y={H - 7} fontSize="11.5" textAnchor={i === len - 1 ? 'end' : 'middle'} fill="#6b756f">{l}</text>)}
      {markers.map((m, i) => m.index >= 0 && <g key={i}><line x1={x(m.index)} x2={x(m.index)} y1={pad.t} y2={H - pad.b} stroke="#a39b87" strokeDasharray="3 3" /><text x={x(m.index) - 6} y={pad.t + 11} fontSize="11.5" textAnchor="end" fill="#46524d">{m.label}</text></g>)}
      {series.map(s => {
        const pts = s.data.map((v, i) => (v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean).join(' ');
        return <polyline key={s.name} points={pts} fill="none" stroke={s.color} strokeWidth={s.width || 2.2} strokeDasharray={s.dash || ''} strokeLinejoin="round"><title>{s.name}</title></polyline>;
      })}
    </svg>
  );
}

export function Funnel({ steps }) {
  const max = Math.max(...steps.map(s => Math.max(s.value || 0, s.target || 0)), 1);
  // sqrt scale keeps the small end of the funnel readable; the numbers themselves are printed.
  const w = v => Math.sqrt((v || 0) / max) * 100;
  return (
    <div className="funnel">
      {steps.map((s, i) => (
        <React.Fragment key={s.label}>
          {i > 0 && <div className="fconv">↓ {s.conv} <span className="muted">{s.convLabel}</span></div>}
          <div className="fstep">
            <div className="fl">{s.label}<small>{s.sub}</small></div>
            <div className="fb" title={s.target ? `Target ${n(s.target)}` : ''}><i style={{ width: w(s.value) + '%', background: s.color || 'var(--ink)' }} />{s.target ? <em style={{ left: Math.min(100, w(s.target)) + '%' }} /> : null}</div>
            <div className="fv num">{n(s.value)}</div>
          </div>
        </React.Fragment>
      ))}
    </div>
  );
}

export function CapacityBars({ days }) {
  return (
    <div className="stack" style={{ gap: 12 }}>
      {days.map(d => {
        const u = d.demand / d.cap, over = d.demand > d.cap;
        return (
          <div key={d.date}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
              <b style={{ fontSize: 13 }}>{d.label}</b>
              <span className="num" style={{ fontSize: 12.5 }}><Tag kind={d.kind === 'actual' ? 'actual' : 'forecast'} /> {n(d.demand)} / {n(d.cap)} · <b className={over ? 'bad' : u > 0.9 ? 'warn' : ''}>{pct(u)}</b></span>
            </div>
            <Bar value={Math.min(d.demand, d.cap)} max={d.cap} tone={over ? 'b' : d.kind === 'actual' ? '' : 'c'} />
            {over && <div className="bad" style={{ fontSize: 12, marginTop: 3 }}>Demand exceeds the cap by {n(d.over)}: cap passes or open a waitlist.</div>}
          </div>
        );
      })}
    </div>
  );
}

// tiny, safe Markdown renderer for chat answers (bold, italics, code, lists, tables, headings)
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\n]+?)\*(?=[\s).,;:!?]|$)/g, '$1<i>$2</i>').replace(/`([^`]+?)`/g, '<code>$1</code>');
export function Markdown({ text }) {
  const html = useMemo(() => {
    const lines = String(text || '').split('\n'); const out = []; let i = 0;
    while (i < lines.length) {
      const l = lines[i];
      if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || '')) {
        const cells = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => inline(c.trim()));
        let h = `<table><thead><tr>${cells(l).map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>`; i += 2;
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { h += `<tr>${cells(lines[i]).map(c => `<td>${c}</td>`).join('')}</tr>`; i++; }
        out.push(h + '</tbody></table>'); continue;
      }
      if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
        const ordered = /^\s*\d+[.)]\s+/.test(l); let h = ordered ? '<ol>' : '<ul>';
        while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) { h += `<li>${inline(lines[i].replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>`; i++; }
        out.push(h + (ordered ? '</ol>' : '</ul>')); continue;
      }
      if (/^#{1,4}\s+/.test(l)) { out.push(`<h4>${inline(l.replace(/^#{1,4}\s+/, ''))}</h4>`); i++; continue; }
      if (!l.trim()) { i++; continue; }
      let p = l; i++;
      while (i < lines.length && lines[i].trim() && !/^\s*([-*•]|\d+[.)])\s+/.test(lines[i]) && !/^\s*\|/.test(lines[i]) && !/^#{1,4}\s+/.test(lines[i])) { p += '\n' + lines[i]; i++; }
      out.push(`<p>${inline(p).replace(/\n/g, '<br/>')}</p>`);
    }
    return out.join('');
  }, [text]);
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
