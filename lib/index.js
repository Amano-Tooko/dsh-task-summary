import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { defineTool } from '@deepseek-ai/dsh-tools';

const name = 'task-summary';
const inject = ['tools'];
const API_PATH = '/api/task-summary';
const DATA_FILE = join(homedir(), '.dsh', 'task-summary.json');

const STATUSES = ['待开始', '进行中', '已完成', '暂停'];

function nowIso() {
  return new Date().toISOString();
}

function load() {
  try {
    if (existsSync(DATA_FILE)) {
      const d = JSON.parse(readFileSync(DATA_FILE, 'utf8'));
      if (d && Array.isArray(d.tasks)) return d;
    }
  } catch {}
  return { tasks: [] };
}

function save(data) {
  try {
    mkdirSync(join(homedir(), '.dsh'), { recursive: true });
    writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch {}
}

/** 新增或更新一个任务。args: { id?, title, status?, done?, next?, note? }；ws = 所属工作区。 */
function upsertTask(data, args, ws) {
  const id = args.id || `task-${Date.now()}`;
  const now = nowIso();
  const idx = data.tasks.findIndex((t) => t.id === id);
  const note = typeof args.note === 'string' && args.note.trim() ? args.note.trim() : '';
  const historyEntry = note ? { time: now, note } : null;
  const workspace = typeof ws === 'string' && ws ? ws : undefined;

  if (idx >= 0) {
    const prev = data.tasks[idx];
    data.tasks[idx] = {
      ...prev,
      workspace: workspace ?? prev.workspace,
      title: args.title !== undefined ? args.title : prev.title,
      status: args.status !== undefined ? args.status : prev.status,
      done: args.done !== undefined ? args.done : prev.done || [],
      next: args.next !== undefined ? args.next : prev.next || '',
      history: historyEntry ? [...(prev.history || []), historyEntry] : prev.history || [],
      updatedAt: now,
    };
  } else {
    data.tasks.push({
      id,
      workspace,
      title: args.title || id,
      status: args.status || '待开始',
      done: args.done || [],
      next: args.next || '',
      history: historyEntry ? [historyEntry] : [],
      updatedAt: now,
    });
  }
  return id;
}

/**
 * 排序：有手动 order（AI reorder 保存，按工作区 key）则按 order；否则按状态分组
 * （已完成 → 暂停/进行中 → 待办），组内按 updatedAt 降序（新在上）。
 * ws = 当前工作区；无 workspace 字段的旧任务在所有工作区可见。
 */
function applySort(data, ws) {
  const nws = String(ws || '').toLowerCase().replace(/\\/g, '/');
  const inWs = (t) => !nws || !t.workspace || String(t.workspace).toLowerCase().replace(/\\/g, '/') === nws;
  const inTasks = data.tasks.filter(inWs);
  const others = data.tasks.filter((t) => !inWs(t));
  const wsOrder = ws && data.order && Array.isArray(data.order[ws]) ? data.order[ws] : null;
  let sorted;
  if (wsOrder && wsOrder.length) {
    const byId = new Map(inTasks.map((t) => [t.id, t]));
    sorted = wsOrder.map((id) => byId.get(id)).filter(Boolean)
      .concat(inTasks.filter((t) => !wsOrder.includes(t.id)));
  } else {
    const rank = (t) => t.status === '已完成' ? 0 : (t.status === '暂停' || t.status === '进行中') ? 1 : 2;
    sorted = [...inTasks].sort((a, b) => {
      const r = rank(a) - rank(b);
      if (r !== 0) return r;
      return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
    });
  }
  data.tasks = [...sorted, ...others];
}

/** 返回某工作区下的任务（无 workspace 字段的旧任务全可见）。 */
function tasksInWs(data, ws) {
  if (!ws) return data.tasks;
  const nws = String(ws).toLowerCase().replace(/\\/g, '/');
  return data.tasks.filter((t) => !t.workspace || String(t.workspace).toLowerCase().replace(/\\/g, '/') === nws);
}

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > 1e6) req.destroy();
    });
    req.on('end', () => resolve(body));
    req.on('error', () => resolve(''));
  });
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function apply(ctx, config = {}) {
  const agentOnly = config.agentOnly === true;
  if (!agentOnly) {
  ctx.inject(['webServer'], (scope) => {
    ctx.effect(() => scope.webServer.register({
    kind: 'prefix',
    path: API_PATH,
    handler: async (req, res) => {
      try {
        const u = new URL(req.url, 'http://localhost');
        const sub = u.pathname.replace(API_PATH, '').replace(/\/+$/, '');
        const ws = u.searchParams.get('ws') || undefined;
        const data = load();

        // GET /api/task-summary?ws=xxx -> 该工作区任务
        if (req.method === 'GET' || req.method === 'HEAD') {
          sendJson(res, 200, { ...data, tasks: tasksInWs(data, ws) });
          return;
        }

        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'method not allowed' });
          return;
        }

        let body = {};
        try { body = JSON.parse(await readBody(req) || '{}'); } catch {}

        if (sub === '/update') {
          upsertTask(data, body, ws);
          applySort(data, ws);
          save(data);
          sendJson(res, 200, { ...data, tasks: tasksInWs(data, ws) });
          return;
        }
        if (sub === '/reorder') {
          if (Array.isArray(body.ids)) {
            if (!data.order || typeof data.order !== 'object') data.order = {};
            data.order[ws || ''] = body.ids;
            applySort(data, ws);
            save(data);
          }
          sendJson(res, 200, { ...data, tasks: tasksInWs(data, ws) });
          return;
        }
        if (sub === '/delete') {
          data.tasks = data.tasks.filter((t) => t.id !== body.id);
          applySort(data, ws);
          save(data);
          sendJson(res, 200, { ...data, tasks: tasksInWs(data, ws) });
          return;
        }

        sendJson(res, 404, { error: 'not found', sub });
      } catch (err) {
        sendJson(res, 500, { error: String((err && err.message) || err) });
      }
    },
  }), 'task-summary: api');
  });
  } else {
  // AI 工具：task_summary_update —— 让 agent 直接读写任务
  ctx.tools.register(defineTool({
    name: 'task_summary_update',
    description: [
      '新增或更新并行任务进度，记录"已完成 / 下一步 / 备注"。',
      '当用户要求记录任务状态、更新进展、新增并行任务时使用。',
      '传 id 则更新该任务（不存在则按此 id 新建）；不传 id 则新建。',
      'note 会追加到该任务的历史记录。',
    ].join(' '),
    parameters: {
      id: {
        type: 'string',
        description: '任务 id（可选；更新时传，新建可省略）',
      },
      title: {
        type: 'string',
        description: '任务标题',
      },
      status: {
        type: 'string',
        enum: STATUSES,
        description: '任务状态',
      },
      done: {
        type: 'array',
        items: { type: 'string' },
        description: '已完成的事项列表',
      },
      next: {
        type: 'string',
        description: '下一步要做的事',
      },
      note: {
        type: 'string',
        description: '本次更新备注（会记入历史）',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          tasks: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: true,
              properties: {
                id: { type: 'string' },
                title: { type: 'string' },
                status: { type: 'string' },
                done: { type: 'array', items: { type: 'string' } },
                next: { type: 'string' },
                history: {
                  type: 'array',
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                      time: { type: 'string' },
                      note: { type: 'string' },
                    },
                  },
                },
                updatedAt: { type: 'string' },
              },
            },
          },
        },
      },
      render: (_args, value) => {
        const list = Array.isArray(value.tasks) ? value.tasks : [];
        const active = list.filter((t) => t.status !== '已完成').length;
        const done = list.filter((t) => t.status === '已完成').length;
        return [{
          type: 'text',
          text: `任务总览已更新：共 ${list.length} 项（进行中 ${active} 项，已完成 ${done} 项）。`,
        }];
      },
    },
    execute: async (args, exec) => {
      const ws = exec?.agent?.session?.cwd || exec?.agent?.session?.header?.cwd;
      const data = load();
      upsertTask(data, args, ws);
      applySort(data, ws);
      save(data);
      return { tasks: tasksInWs(data, ws) };
    },
  }));
  ctx.tools.register(defineTool({
    name: 'task_summary_reorder',
    description: '调整任务总览的显示顺序。传完整的任务 id 列表（按目标从上到下的顺序）。',
    parameters: {
      ids: {
        type: 'array',
        items: { type: 'string' },
        description: '完整的任务 id 列表，按想要从上到下的顺序排列',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          tasks: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: true,
              properties: {
                id: { type: 'string' },
                title: { type: 'string' },
                status: { type: 'string' },
              },
            },
          },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `任务顺序已调整（共 ${Array.isArray(value.tasks) ? value.tasks.length : 0} 项）。`,
      }],
    },
    execute: async (args, exec) => {
      const ws = exec?.agent?.session?.cwd || exec?.agent?.session?.header?.cwd;
      const data = load();
      if (Array.isArray(args.ids)) {
        if (!data.order || typeof data.order !== 'object') data.order = {};
        data.order[ws || ''] = args.ids;
        applySort(data, ws);
        save(data);
      }
      return { tasks: tasksInWs(data, ws) };
    },
  }));
  }
}

export { apply, inject, name };
