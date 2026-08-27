(function () {
  'use strict';
  if (typeof window === 'undefined' || !window.__ModuleLoader__ || !window.__ModuleLoader__.load) return;

  const PACKAGE_ID = 'dsh-task-summary';
  const API_URL = '/api/task-summary';
  const TAB_ID = 'task-summary:overview';
  const STYLE_ID = 'task-summary-style';

  window.__ModuleLoader__.load({
    id: PACKAGE_ID,
    factory: function (require) {
      const module = { exports: {} };
      const React = require('react');
      const { useState, useEffect, useRef, useCallback } = React;

      function ensureStyle() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
.ts-root { font: 13px/1.5 system-ui, "Segoe UI", sans-serif; user-select: none; padding: 8px; }
.ts-root * { box-sizing: border-box; }
.ts-addbar { display: flex; align-items: center; gap: 8px; padding: 6px 4px 10px; }
.ts-add { flex: 1; background: transparent; border: 1px dashed var(--dsw-alias-hairline); color: var(--dsw-alias-label-secondary); border-radius: 8px; padding: 6px 10px; cursor: pointer; font-size: 13px; }
.ts-add:hover { background: var(--dsw-alias-interactive-bg-hover); }
.ts-list { display: flex; flex-direction: column; max-height: calc(100vh - 150px); overflow-y: auto; padding-right: 2px; }
.ts-row { display: flex; align-items: center; gap: 10px; padding: 9px 8px; border-radius: 8px; cursor: pointer; }
.ts-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.ts-row.selected { background: var(--dsw-alias-interactive-bg-active); }
.ts-circle { width: 19px; height: 19px; border-radius: 50%; border: 1.5px solid var(--dsw-alias-label-tertiary); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex: none; transition: all .15s var(--ds-ease-in-out, ease); }
.ts-circle:hover { transform: scale(1.15); }
.ts-circle.done { background: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); color: #fff; font-size: 13px; font-weight: 700; }
.ts-circle.running { border: 1.5px dashed var(--dsw-alias-accent); animation: ts-spin 1.4s linear infinite; }
.ts-circle.paused { border-color: var(--dsw-alias-state-warn-primary); }
@keyframes ts-spin { to { transform: rotate(360deg); } }
.ts-title { flex: 1; color: var(--dsw-alias-label-primary); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ts-title.done { text-decoration: line-through; color: var(--dsw-alias-label-tertiary); }
.ts-right { flex: none; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.ts-right.done { color: var(--dsw-alias-state-success-primary); }
.ts-right.running { color: var(--dsw-alias-accent); }
.ts-detail { margin: 2px 4px 8px 37px; padding: 8px 10px; background: var(--dsw-alias-interactive-bg-active); border-radius: 8px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.ts-detail .row { margin: 2px 0; }
.ts-detail .label { color: var(--dsw-alias-label-tertiary); margin-right: 6px; }
.ts-detail .del { margin-top: 6px; color: var(--dsw-alias-state-error-primary); cursor: pointer; font-size: 12px; }
.ts-form { margin: 4px 4px 10px 37px; padding: 8px 10px; background: var(--dsw-alias-interactive-bg-active); border-radius: 8px; display: flex; flex-direction: column; gap: 6px; }
.ts-form input, .ts-form textarea { background: var(--dsw-alias-button-elevated-fill, var(--dsw-alias-interactive-bg-hover)); border: 1px solid var(--dsw-alias-hairline); color: var(--dsw-alias-label-primary); border-radius: 6px; padding: 5px 8px; font-size: 13px; }
.ts-form .btns { display: flex; gap: 8px; }
.ts-form button { border: none; border-radius: 6px; padding: 5px 12px; cursor: pointer; font-size: 12px; }
.ts-form .save { background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-accent)); color: #fff; }
.ts-form .cancel { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-secondary); }
.ts-empty { padding: 24px 8px; text-align: center; color: var(--dsw-alias-label-tertiary); }
.ts-loading { display: flex; justify-content: center; padding: 24px; }
.ts-spinner { width: 18px; height: 18px; border: 2px solid var(--dsw-alias-hairline); border-top-color: var(--dsw-alias-accent); border-radius: 50%; animation: ts-spin .7s linear infinite; }
`;
        document.head.appendChild(style);
      }

      function fmtTime(iso) {
        if (!iso) return '';
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return '';
        const p = (n) => String(n).padStart(2, '0');
        return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
      }

      function runDuration(iso) {
        if (!iso) return '';
        const t = Date.parse(iso);
        if (!Number.isFinite(t)) return '';
        const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
        if (sec < 60) return `${sec}s`;
        const m = Math.floor(sec / 60);
        if (m < 60) return `${m}m`;
        return `${Math.floor(m / 60)}h ${m % 60}m`;
      }

      function rightText(task) {
        if (task.status === '已完成') return fmtTime(task.updatedAt);
        if (task.status === '进行中') return `运行 ${runDuration(task.updatedAt)}`;
        if (task.status === '暂停') return '暂停';
        return '待办';
      }

      function rightClass(task) {
        if (task.status === '已完成') return 'done';
        if (task.status === '进行中') return 'running';
        return '';
      }

      function circleClass(status) {
        if (status === '已完成') return 'ts-circle done';
        if (status === '进行中') return 'ts-circle running';
        if (status === '暂停') return 'ts-circle paused';
        return 'ts-circle';
      }

      function TaskSummaryView() {
        const [tasks, setTasks] = useState([]);
        const [selectedId, setSelectedId] = useState(null);
        const [adding, setAdding] = useState(false);
        const [loading, setLoading] = useState(true);
        const [form, setForm] = useState({ title: '', next: '' });
        const alive = useRef(true);

        const refresh = useCallback(async () => {
          try {
            const ws = getCurrentWs();
            const res = await fetch(`${API_URL}${ws ? `?ws=${encodeURIComponent(ws)}` : ''}`, { cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            if (alive.current) { setTasks(json.tasks || []); setLoading(false); }
          } catch (e) {
            if (alive.current) { setLoading(false); }
          }
        }, []);

        useEffect(() => {
          alive.current = true;
          refresh();
          const timer = setInterval(refresh, 3000);
          return () => { alive.current = false; clearInterval(timer); };
        }, [refresh]);

        const update = useCallback(async (body) => {
          try {
            const ws = getCurrentWs();
            const res = await fetch(`${API_URL}/update${ws ? `?ws=${encodeURIComponent(ws)}` : ''}`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(body),
            });
            if (!res.ok) throw new Error(String(res.status));
            const json = await res.json();
            if (alive.current) setTasks(json.tasks || []);
          } catch {}
        }, []);

        const del = useCallback(async (id) => {
          try {
            const ws = getCurrentWs();
            const res = await fetch(`${API_URL}/delete${ws ? `?ws=${encodeURIComponent(ws)}` : ''}`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ id }),
            });
            if (!res.ok) throw new Error(String(res.status));
            const json = await res.json();
            if (alive.current) { setTasks(json.tasks || []); setSelectedId(null); }
          } catch {}
        }, []);

        const toggleStatus = useCallback((task) => {
          if (task.status === '已完成') {
            update({ id: task.id, status: '待开始' });
          } else {
            update({ id: task.id, status: '已完成' });
          }
        }, [update]);

        const submitAdd = useCallback(() => {
          const title = form.title.trim();
          if (!title) return;
          update({ title, status: '待开始', next: form.next.trim() || '' });
          setForm({ title: '', next: '' });
          setAdding(false);
        }, [form, update]);

        if (loading) {
          return React.createElement('div', { className: 'ts-root ts-loading' },
            React.createElement('div', { className: 'ts-spinner' })
          );
        }

        const rows = tasks.map((task) => {
          const sel = task.id === selectedId;
          return React.createElement('div', { key: task.id },
            React.createElement('div', {
              className: `ts-row${sel ? ' selected' : ''}`,
              onClick: () => setSelectedId(sel ? null : task.id),
            },
              React.createElement('span', {
                className: circleClass(task.status),
                onClick: (e) => { e.stopPropagation(); toggleStatus(task); },
              }, task.status === '已完成' ? '✓' : ''),
              React.createElement('div', { className: `ts-title${task.status === '已完成' ? ' done' : ''}` }, task.title),
              React.createElement('div', { className: `ts-right ${rightClass(task)}` }, rightText(task))
            ),
            sel
              ? React.createElement('div', { className: 'ts-detail' },
                  (task.done && task.done.length)
                    ? React.createElement('div', { className: 'row' },
                        React.createElement('span', { className: 'label' }, '✓'),
                        task.done.join('；'))
                    : null,
                  task.next
                    ? React.createElement('div', { className: 'row' },
                        React.createElement('span', { className: 'label' }, '下一步'),
                        task.next)
                    : null,
                  (task.history && task.history.length)
                    ? task.history.slice(-3).map((h, i) =>
                        React.createElement('div', { className: 'row', key: i },
                          React.createElement('span', { className: 'label' }, fmtTime(h.time)),
                          h.note))
                    : null,
                  React.createElement('div', { className: 'del', onClick: () => del(task.id) }, '删除')
                )
              : null
          );
        });

        return React.createElement('div', { className: 'ts-root' },
          React.createElement('div', { className: 'ts-addbar' },
            React.createElement('button', { className: 'ts-add', onClick: () => setAdding(!adding) },
              adding ? '取消' : '➕ 新增任务')
          ),
          adding
            ? React.createElement('div', { className: 'ts-form' },
                React.createElement('input', {
                  placeholder: '任务标题',
                  value: form.title,
                  onChange: (e) => setForm({ ...form, title: e.target.value }),
                }),
                React.createElement('input', {
                  placeholder: '下一步（可选）',
                  value: form.next,
                  onChange: (e) => setForm({ ...form, next: e.target.value }),
                }),
                React.createElement('div', { className: 'btns' },
                  React.createElement('button', { className: 'save', onClick: submitAdd }, '保存'),
                  React.createElement('button', { className: 'cancel', onClick: () => setAdding(false) }, '取消'))
              )
            : null,
          tasks.length === 0
            ? React.createElement('div', { className: 'ts-empty' }, '暂无任务 · 点上方「➕ 新增任务」或让 AI 记录')
            : React.createElement('div', { className: 'ts-list' }, rows)
        );
      }

      let sessionsService = null;
      const inject = ['sessions'];

      function getCurrentWs() {
        try {
          const snap = sessionsService && sessionsService.list && sessionsService.list.getSnapshot
            ? sessionsService.list.getSnapshot()
            : null;
          const curId = snap && snap.current;
          const cur = curId && snap.byId ? snap.byId[curId] : null;
          return cur && cur.cwd ? cur.cwd : '';
        } catch { return ''; }
      }

      function apply(ctx) {
        sessionsService = ctx.sessions;
        ensureStyle();
        const registerWithService = (service) => {
          if (!service || typeof service.registerTab !== 'function') return;
          try {
            service.registerTab({
              id: TAB_ID,
              title: () => '任务总览',
              icon: '📋',
              order: 90,
              single: true,
              component: (props) => React.createElement(TaskSummaryView, { visible: props.visible }),
            });
          } catch (e) {
            console.error('[task-summary] registerTab failed:', e);
          }
        };
        ctx.inject(['betterSidebar'], (scope) => {
          registerWithService(scope.betterSidebar);
        });
      }

      module.exports = { name: 'task-summary', inject, apply };
      return module.exports;
    },
  });
})();
