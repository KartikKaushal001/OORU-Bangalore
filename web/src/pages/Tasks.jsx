import React, { useState } from 'react';
import { Card, Modal, Field, Pill, Tag, Empty, dshort, TASK_STATUS } from '../ui.jsx';

export function TaskForm({ data, task, preset, onClose, act }) {
  const [f, setF] = useState(() => task ? { ...task, campaign_id: task.campaign_id || '' } : { title: '', description: '', campaign_id: '', owner_id: data.team[0].id, due_date: data.settings.as_of, status: 'todo', priority: 'medium', next_action: '', notes: '', ...(preset || {}) });
  const [err, setErr] = useState(null);
  const set = k => e => setF(v => ({ ...v, [k]: e.target.value }));
  const save = async () => {
    try {
      const body = Object.fromEntries(['title', 'description', 'campaign_id', 'owner_id', 'due_date', 'status', 'priority', 'next_action', 'notes'].map(k => [k, f[k]]));
      if (task) await act(`/tasks/${task.id}`, 'PUT', body, 'Task saved'); else await act('/tasks', 'POST', body, 'Task created');
      onClose();
    } catch (e) { setErr(e.message); }
  };
  const del = async () => { if (window.confirm('Delete this task?')) { try { await act(`/tasks/${task.id}`, 'DELETE', null, 'Task deleted'); onClose(); } catch (e) { setErr(e.message); } } };
  return (
    <Modal title={task ? 'Edit task' : 'New task'} onClose={onClose}
      footer={<>{task && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={del}>Delete</button>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>{task ? 'Save task' : 'Create task'}</button></>}>
      {err && <div className="err" style={{ marginBottom: 12 }}>{err}</div>}
      <div className="form">
        <Field label="Task" full><input value={f.title} onChange={set('title')} autoFocus placeholder="What needs to happen?" /></Field>
        <Field label="Related campaign"><select value={f.campaign_id || ''} onChange={set('campaign_id')}><option value="">None</option>{data.campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Owner"><select value={f.owner_id} onChange={set('owner_id')}>{data.team.map(t => <option key={t.id} value={t.id}>{t.name} — {t.role}</option>)}</select></Field>
        <Field label="Deadline"><input type="date" value={f.due_date || ''} onChange={set('due_date')} /></Field>
        <Field label="Priority"><select value={f.priority} onChange={set('priority')}>{['high', 'medium', 'low'].map(p => <option key={p}>{p}</option>)}</select></Field>
        <Field label="Status"><select value={f.status} onChange={set('status')}>{Object.entries(TASK_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Next action"><input value={f.next_action || ''} onChange={set('next_action')} placeholder="The very next step" /></Field>
        <Field label="Description" full><textarea value={f.description || ''} onChange={set('description')} /></Field>
        <Field label="Notes" full><textarea value={f.notes || ''} onChange={set('notes')} /></Field>
      </div>
    </Modal>
  );
}

export default function Tasks({ data, act, toast }) {
  const [owner, setOwner] = useState(''), [campaign, setCampaign] = useState(''), [onlyOverdue, setOnlyOverdue] = useState(false), [q, setQ] = useState('');
  const [modal, setModal] = useState(null);
  const rows = data.tasks.filter(t => (!owner || t.owner_id === owner) && (!campaign || String(t.campaign_id) === campaign) && (!onlyOverdue || t.overdue) && (!q || t.title.toLowerCase().includes(q.toLowerCase())));
  const overdue = data.tasks.filter(t => t.overdue), open = data.tasks.filter(t => t.status !== 'done');
  const stalled = data.decisions.filter(d => d.stalled);
  const move = async (t, status) => { try { await act(`/tasks/${t.id}`, 'PUT', { status }, status === 'done' ? 'Task completed' : 'Task updated'); } catch (e) { toast(e.message); } };
  return (
    <div className="stack">
      <div className="grid g4">
        <div className="kpi"><div className="lab">Open tasks</div><div className="val num">{open.length}</div><div className="sub">{data.tasks.length - open.length} done</div></div>
        <div className="kpi"><div className="lab">Overdue</div><div className={'val num ' + (overdue.length ? 'bad' : '')}>{overdue.length}</div><div className="sub">relative to the as-of date, {dshort(data.settings.as_of)}</div></div>
        <div className="kpi"><div className="lab">Blocked</div><div className="val num">{data.tasks.filter(t => t.status === 'blocked').length}</div><div className="sub">waiting on a decision or input</div></div>
        <div className="kpi"><div className="lab">Stalled campaigns</div><div className={'val num ' + (stalled.length ? 'warn' : '')}>{stalled.length}</div><div className="sub">{stalled.map(s => s.name).join(', ') || 'none: every active campaign is moving'}</div></div>
      </div>
      <Card title="Task board" hint="Click a card to edit · use the buttons to move it" right={<button className="btn primary" onClick={() => setModal({})}>New task</button>}>
        <div className="filters">
          <input placeholder="Search tasks" value={q} onChange={e => setQ(e.target.value)} />
          <select value={owner} onChange={e => setOwner(e.target.value)}><option value="">All owners</option>{data.team.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          <select value={campaign} onChange={e => setCampaign(e.target.value)}><option value="">All campaigns</option>{data.campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <label className="row" style={{ fontSize: 13 }}><input type="checkbox" checked={onlyOverdue} onChange={e => setOnlyOverdue(e.target.checked)} /> Overdue only</label>
        </div>
        <div className="kan">
          {Object.entries(TASK_STATUS).map(([status, label]) => {
            const list = rows.filter(t => t.status === status);
            return (
              <div className="kcol" key={status}>
                <h3><span>{label}</span><span>{list.length}</span></h3>
                {list.length === 0 && <Empty>None</Empty>}
                {list.map(t => (
                  <div key={t.id} className={'tcard' + (t.overdue ? ' od' : '')} onClick={() => setModal({ task: t })}>
                    <div className="tt">{t.title}</div>
                    {t.next_action && <div className="muted" style={{ fontSize: 12, marginTop: 3 }}>Next: {t.next_action}</div>}
                    <div className="tm">
                      <Pill tone={{ high: 'bad', medium: 'warn', low: 'mute' }[t.priority]}>{t.priority}</Pill>
                      <span>{t.owner_name}</span><span className={t.overdue ? 'bad' : ''}>· due {dshort(t.due_date)}{t.overdue ? ` (${t.days_overdue}d late)` : ''}</span>
                      {t.origin === 'ai' && <Tag kind="ai" />}
                    </div>
                    {t.campaign_name && <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>{t.campaign_name}</div>}
                    <div className="row" style={{ marginTop: 6, gap: 4 }} onClick={e => e.stopPropagation()}>
                      {status !== 'in_progress' && status !== 'done' && <button className="btn sm" onClick={() => move(t, 'in_progress')}>Start</button>}
                      {status !== 'done' && <button className="btn sm" onClick={() => move(t, 'done')}>Complete</button>}
                      {status === 'done' && <button className="btn sm" onClick={() => move(t, 'todo')}>Reopen</button>}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </Card>
      {modal && <TaskForm data={data} task={modal.task} preset={modal.preset} act={act} onClose={() => setModal(null)} />}
    </div>
  );
}
