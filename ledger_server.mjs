// #18 语音记账本地服务：账本与规则解析都在本机；AI 兜底调用 DeepSeek deepseek-flash（仅规则 0 行时）。
// 解析复用 asr/parse_local.py（Python 子进程），对账/日周报/备料全部本地计算。
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {writeFileSync, unlinkSync, existsSync, statSync, mkdirSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {extract as aiExtract, deepseekKey, AI_MODEL} from './asr/deepseek_extract.mjs';

const exec = promisify(execFile);
const PAGE = new URL('./18-语音记账.html', import.meta.url);
const PARSE_PY = new URL('./asr/parse_local.py', import.meta.url);
const ASR_PY = new URL('./asr/transcribe_local.py', import.meta.url);
const FORECAST_PY = new URL('./prep/forecast.py', import.meta.url);
const LEDGER_CSV = new URL('./验收素材/30天账本.csv', import.meta.url);

const DISHES = ['鱼籽炸酱面', '芝麻热干面', '五香卤蛋'];
const SALES = [1800, 1200, 200];          // 分
const TODAY = '2026-12-18';

// 本地 ASR 是否就绪：模型文件存在且 >10MB（残缺文件不算）
const ASR_MODELS = new URL('../../_github参考/models/', import.meta.url);
const asrReady = () => ['sensevoice', 'paraformer-zh-small'].some(n => {
  try {
    const p = fileURLToPath(new URL(n + '/model.int8.onnx', ASR_MODELS));
    return existsSync(p) && statSync(p).size > 10e6;
  } catch { return false; }
});

// ---------- 本机账本存储：SQLite（按店主账户隔离）；老版本 Node 自动降级为会话内存 ----------
let DatabaseSync = null;
try { ({DatabaseSync} = await import('node:sqlite')); } catch { /* Node < 22.5：降级为会话内存 */ }

const DATA_DIR = new URL('./data/', import.meta.url);
const DB_FILE = new URL('./data/ledger.db', import.meta.url);
const DEFAULT_ACCOUNT = '陶仙居店主';
const DAY_NUM = v => (typeof v === 'string' && /^-?\d+$/.test(v) ? Number(v) : v);

const store = (() => {
  const mem = {accounts: [], entries: [], aid: 1, eid: 1};
  let db = null;
  if (DatabaseSync) {
    try {
      mkdirSync(fileURLToPath(DATA_DIR), {recursive: true});
      db = new DatabaseSync(fileURLToPath(DB_FILE));
      db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
        CREATE TABLE IF NOT EXISTS accounts(
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL UNIQUE,
          created_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS entries(
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
          day TEXT NOT NULL, kind TEXT NOT NULL, name TEXT, mode TEXT,
          qty REAL, cents INTEGER, created_at TEXT NOT NULL);`);
    } catch (e) {
      console.error('[store] SQLite 不可用，降级为会话内存：', String(e.message || e).slice(0, 200));
      db = null;
    }
  }
  const mode = db ? 'sqlite' : 'memory';
  const now = () => new Date().toISOString();

  function ensureAccount(name) {
    const n = (String(name ?? '').trim() || DEFAULT_ACCOUNT).slice(0, 20);
    if (db) {
      db.prepare('INSERT OR IGNORE INTO accounts(name,created_at) VALUES(?,?)').run(n, now());
      const r = db.prepare('SELECT id,name,created_at FROM accounts WHERE name=?').get(n);
      return {id: r.id, name: r.name, createdAt: r.created_at};
    }
    let a = mem.accounts.find(x => x.name === n);
    if (!a) { a = {id: mem.aid++, name: n, createdAt: now()}; mem.accounts.push(a); }
    return {...a};
  }
  function listAccounts() {
    if (db) return db.prepare('SELECT id,name,created_at FROM accounts ORDER BY id').all()
      .map(r => ({id: r.id, name: r.name, createdAt: r.created_at}));
    return mem.accounts.map(a => ({...a}));
  }
  function hasAccount(id) {
    if (!Number.isInteger(id)) return false;
    if (db) return !!db.prepare('SELECT 1 FROM accounts WHERE id=?').get(id);
    return mem.accounts.some(a => a.id === id);
  }
  function listEntries(id) {
    if (db) return db.prepare('SELECT id,day,kind,name,mode,qty,cents,created_at FROM entries WHERE account_id=? ORDER BY id').all(id)
      .map(r => ({id: r.id, day: DAY_NUM(r.day), kind: r.kind, name: r.name, mode: r.mode,
        qty: r.qty, cents: r.cents, createdAt: r.created_at}));
    return mem.entries.filter(e => e.accountId === id).map(({accountId, ...rest}) => ({...rest}));
  }
  function appendEntries(id, rows) {
    const t = now();
    if (db) {
      const ins = db.prepare('INSERT INTO entries(account_id,day,kind,name,mode,qty,cents,created_at) VALUES(?,?,?,?,?,?,?,?)');
      db.exec('BEGIN');
      try {
        for (const r of rows) ins.run(id, String(r.day), r.kind, r.name, r.mode, r.qty, r.cents, t);
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    } else {
      for (const r of rows) mem.entries.push({id: mem.eid++, accountId: id, ...r, createdAt: t});
    }
    return listEntries(id);
  }
  function clearEntries(id) {
    if (db) db.prepare('DELETE FROM entries WHERE account_id=?').run(id);
    else mem.entries = mem.entries.filter(e => e.accountId !== id);
  }
  function countEntries() {
    if (db) return db.prepare('SELECT COUNT(*) AS n FROM entries').get().n;
    return mem.entries.length;
  }
  ensureAccount(DEFAULT_ACCOUNT);   // 首次启动即有店主账户
  return {mode, ensureAccount, listAccounts, hasAccount, listEntries, appendEntries, clearEntries, countEntries};
})();

// 校验前端送来的入账行：只接受本单口径，字段越界一律拒绝
function normEntry(e) {
  if (!e || typeof e !== 'object') return null;
  const kind = e.kind === 'sale' ? 'sale' : e.kind === 'buy' ? 'buy' : null;
  if (!kind) return null;
  const day = (typeof e.day === 'number' && Number.isInteger(e.day) && e.day <= 0 && e.day >= -2) ? e.day
    : (typeof e.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.day)) ? e.day : null;
  if (day === null) return null;
  const num = v => (v === null || v === undefined || v === '' ? null : (Number.isFinite(+v) ? +v : null));
  const qty = num(e.qty), cents = num(e.cents);
  return {
    day, kind,
    name: typeof e.name === 'string' ? e.name.slice(0, 20) : null,
    mode: typeof e.mode === 'string' ? e.mode.slice(0, 12) : null,
    qty: qty === null ? null : Math.round(qty * 100) / 100,
    cents: cents === null ? null : Math.round(cents),
  };
}

// ---------- 备料模型对照（statsforecast）：启动时算一次并缓存；失败则页面不显示模型行 ----------
let forecast = null, forecastState = 'pending', forecastPromise = null;
function loadForecast() {
  if (forecastPromise) return forecastPromise;
  forecastPromise = exec('python', ['-X', 'utf8', fileURLToPath(FORECAST_PY)], {timeout: 120000, maxBuffer: 1e6})
    .then(({stdout}) => { forecast = JSON.parse(stdout.trim().split(/\r?\n/).pop()); forecastState = 'ready'; })
    .catch(e => { console.error('[forecast] 未启用：', String(e.stderr || e.message || e).slice(0, 300)); forecastState = 'off'; });
  return forecastPromise;
}

// ---------- AI 兜底（DeepSeek deepseek-flash）：只在本地规则解析 0 行时调用 ----------
// 密钥来自环境变量 DEEPSEEK_API_KEY 或本机 DPAPI 文件（%LOCALAPPDATA%\SAIG\Taoxianju\deepseek.dpapi）；
// 没有密钥时自动跳过兜底，不影响主路径。只发送这一句转写文本，不发送账本/账户数据。
let aiKeyCache = null;
function aiReady() {
  if (aiKeyCache === null) { try { aiKeyCache = deepseekKey() || ''; } catch { aiKeyCache = ''; } }
  return !!aiKeyCache;
}

function readLedger() {
  const lines = readFileSync(LEDGER_CSV, 'utf8').trim().split(/\r?\n/).slice(1);
  return lines.map(l => { const c = l.split(','); return {
    day: c[0], qty: [ +c[1], +c[2], +c[3] ], cost: Math.round(+c[4] * 100), weather: c[5]
  };});
}
const ledger = readLedger();
const dayIndex = new Map(ledger.map((r, i) => [r.day, i]));

function revenue(row) { return row.qty.reduce((a, q, i) => a + q * SALES[i], 0); }

function baselineFor(entries) {
  // 三天基线：静态账本 + 该账户已入账流水（与报表同一套覆盖/累加规则），
  // 这样同一句话入账后再报一次，不会重复补差额。
  const todayIdx = dayIndex.get(TODAY);
  const work = [0, 1, 2].map(k => ({...ledger[todayIdx - k], qty: [...ledger[todayIdx - k].qty]}));
  for (const c of entries || []) {
    const off = typeof c.day === 'number' ? -c.day : todayIdx - dayIndex.get(c.day);
    if (!Number.isInteger(off) || off < 0 || off > 2) continue;
    if (c.kind !== 'sale') continue;
    const d = DISHES.indexOf(c.name);
    if (d < 0 || !Number.isFinite(c.qty)) continue;
    if (c.mode === 'total') work[off].qty[d] = c.qty;
    else work[off].qty[d] += c.qty;
  }
  return work.map(r => r.qty);
}

function reconcile(rows, entries) {
  const b = baselineFor(entries);
  return rows.map(r => {
    // 销售未说"一共/总共"也没说"又/另外"→口径待问，不猜总量也不猜增量
    if (r.kind === 'sale' && r.mode === 'unknown') {
      const k = r.name == null ? -1 : DISHES.indexOf(r.name);
      return { ...r, unitCents: k >= 0 ? SALES[k] : null, orig: null, delta: null,
        state: '追问口径', amount: null };
    }
    const idx = r.name == null ? -1 : DISHES.indexOf(r.name);
    const orig = r.kind === 'sale' && idx !== -1 ? b[-r.day][idx] : null;
    const diff = orig === null ? null : (r.mode === 'total' ? r.qty - orig : r.qty);
    const state = r.kind === 'buy' ? '待确认'
      : diff === null ? '追问面种' : diff < 0 ? '核查差异' : diff === 0 ? '无需补记' : '待确认';
    const delta = diff !== null && diff > 0 ? diff : null;
    const amount = r.kind === 'buy'
      ? (r.cents !== null ? (r.mode === 'each' ? r.cents * r.qty : r.cents) : null)
      : (delta === null || idx < 0 ? null : delta * SALES[idx]);
    const unitCents = r.kind === 'sale' ? (idx < 0 ? null : SALES[idx])
      : (r.mode === 'each' ? r.cents : null);
    return { ...r, unitCents, orig, delta, state, amount };
  });
}

function parseLocal(text) {
  return exec('python', ['-X', 'utf8', fileURLToPath(PARSE_PY), text])
    .then(({stdout}) => JSON.parse(stdout));
}

function reports(committed) {
  // committed: [{day,kind,name,mode,qty,cents}] 已确认行
  const work = ledger.map(r => ({...r, qty: [...r.qty], cost: r.cost}));
  const todayIdx = dayIndex.get(TODAY);
  const dayToIndex = d => {
    if (typeof d === 'string') return dayIndex.get(d);
    return todayIdx + d; // 相对偏移：0=今天 -1=昨天 -2=前天
  };
  for (const c of committed) {
    const i = dayToIndex(c.day);
    if (i == null || i < 0 || i >= work.length) continue;
    if (c.kind === 'buy') { work[i].cost += (c.mode === 'each' ? c.cents * c.qty : c.cents); continue; }
    const d = DISHES.indexOf(c.name);
    if (d < 0) continue;
    // total：口述全天总数直接覆盖；add：增量累加
    if (c.mode === 'total') work[i].qty[d] = c.qty;
    else work[i].qty[d] += c.qty;
  }
  const idx = dayIndex.get(TODAY);
  const sum = (from, to) => {
    const rows = work.slice(from, to + 1);
    const q = [0, 0, 0]; let cost = 0;
    rows.forEach(r => { r.qty.forEach((v, i) => q[i] += v); cost += r.cost; });
    return { qty: q, revenue: q.reduce((a, v, i) => a + v * SALES[i], 0), cost };
  };
  const monday = idx - ((new Date(TODAY + 'T00:00:00Z').getUTCDay() + 6) % 7);
  return {
    today: sum(idx, idx),
    week: sum(monday, idx),
    lastWeek: sum(monday - 7, monday - 1),
    last7: sum(idx - 6, idx),
    last30: sum(0, ledger.length - 1),
    days: work.map(r => ({ day: r.day, ...r }))
  };
}

function prep(weather, stockKg) {
  const tomorrow = new Date(TODAY + 'T00:00:00Z');
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const target = tomorrow.getUTCDay(); // 明天=周六=6
  const bowls = ledger.filter(r => {
    const d = new Date(r.day + 'T00:00:00Z').getUTCDay();
    return d === target;
  }).slice(-4).map(r => r.qty[0] + r.qty[1]);
  const mean = bowls.reduce((a, b) => a + b, 0) / (bowls.length || 1);
  const factor = weather === '小雨' ? 0.9 : 1.0;
  const n = Math.ceil(mean * factor);
  const stockG = Math.round(stockKg * 1000);
  const buyG = Math.max(0, n * 150 - stockG);
  return { bowls, mean, factor, servings: n, gramsPer: 150, stockG, buyG, buyKg: buyG / 1000 };
}

function send(res, code, obj, type = 'application/json') {
  res.writeHead(code, {'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self';connect-src 'self';script-src 'self' 'unsafe-inline';style-src 'self' 'unsafe-inline';object-src 'none';base-uri 'none';form-action 'none'"});
  res.end(typeof obj === 'string' ? obj : JSON.stringify(obj));
}

export function createLedgerApp({html = readFileSync(PAGE, 'utf8')} = {}) {
  loadForecast();   // 备料模型对照：异步算一次，不阻塞启动
  aiReady();        // 检查 DeepSeek 密钥是否可用（环境变量或本机 DPAPI），只读不联网
  return createServer(async (req, res) => {
    const host = '127.0.0.1:' + res.socket?.server?.address()?.port;
    if (req.headers.host !== host) return send(res, 403, {error: 'local_only'});
    const path = (req.url || '?').split('?')[0] || '/';
    if (req.method === 'GET') {
      if (path === '/') return send(res, 200, html, 'text/html');
      if (path === '/health') return send(res, 200, {ok: true, scope: '#18 local-only',
        committed: store.countEntries(), asr: asrReady(), store: store.mode,
        forecast: forecastState, ai: aiReady() ? AI_MODEL : 'off'});
      if (path === '/api/accounts') return send(res, 200, {accounts: store.listAccounts(), store: store.mode});
      if (path === '/favicon.ico') { res.writeHead(204); return res.end(); }
    }
    if (req.method !== 'POST') return send(res, 404, {error: 'not_found'});

    // 本地 ASR 转写：multipart/form-data 音频，落临时文件后调本地脚本，随即删除
    if (path === '/api/transcribe') {
      const ct = req.headers['content-type'] || '';
      const bm = ct.match(/boundary=([^;]+)/i);
      if (!bm) return send(res, 400, {error: 'multipart_required'});
      const boundary = Buffer.from('--' + bm[1].replace(/^"|"$/g, '').trim());
      const chunks = [];
      let size = 0;
      for await (const c of req) { size += c.length; if (size > 8e6) return send(res, 413, {error: 'audio_too_large'}); chunks.push(c); }
      const buf = Buffer.concat(chunks);
      const p0 = buf.indexOf(boundary);
      const headEnd = p0 < 0 ? -1 : buf.indexOf('\r\n\r\n', p0);
      if (headEnd < 0) return send(res, 400, {error: 'bad_multipart'});
      const head = buf.slice(p0, headEnd).toString('latin1');
      if (!/name="audio"/.test(head)) return send(res, 400, {error: 'no_audio_field'});
      const dataStart = headEnd + 4;
      const nextBoundary = buf.indexOf(boundary, dataStart);
      const dataEnd = nextBoundary < 0 ? buf.length : nextBoundary - 2;
      const cm = head.match(/Content-Type:\s*([^\r\n]+)/i);
      const contentType = cm ? cm[1].trim() : 'audio/wav';
      const ext = contentType.includes('wav') ? '.wav' : contentType.includes('mp4') ? '.m4a'
        : contentType.includes('mpeg') ? '.mp3' : '.webm';
      const tmp = join(tmpdir(), 'txj18-' + randomBytes(6).toString('hex') + ext);
      try {
        writeFileSync(tmp, buf.slice(dataStart, dataEnd));
        const {stdout} = await exec('python', ['-X', 'utf8', fileURLToPath(ASR_PY), tmp],
          {timeout: 120000, maxBuffer: 1e6});
        const d = JSON.parse(stdout.trim().split(/\r?\n/).pop());
        return send(res, 200, d);
      } catch (e) {
        // 细节只进服务端日志，不回显给页面（避免英文堆栈/内部路径直接暴露给店主）
        console.error('[transcribe] failed:', String(e.stderr || e.message || e).slice(0, 400));
        const timedOut = e.killed || /ETIMEDOUT|timed out/i.test(String(e.message || ''));
        return send(res, 503, {error: 'asr_not_ready', message: timedOut
          ? '转写超时：音频过长或本机资源紧张，请稍后重试，或手动填写转写文本后解析。'
          : '本地转写暂时不可用：请稍后重试；若持续失败，可手动填写转写文本后解析。'});
      } finally {
        try { unlinkSync(tmp); } catch {}
      }
    }

    let body = '';
    for await (const c of req) { body += c; if (body.length > 1e6) return send(res, 413, {error: 'too_large'}); }
    let data;
    try { data = JSON.parse(body); } catch { return send(res, 400, {error: 'invalid_json'}); }
    try {
      if (req.url === '/api/parse') {
        if (typeof data.text !== 'string' || !data.text.trim() || data.text.length > 200)
          return send(res, 400, {error: 'invalid_text'});
        let rows = await parseLocal(data.text);
        let source = 'rules', ai = null;
        if (!rows.length && aiReady()) {   // 规则一条都没认出来 → DeepSeek 兜底抽字段（只发这句话文本）
          try {
            const r = await aiExtract(data.text);
            rows = r.rows || [];
            if (rows.length) { source = 'ai'; ai = {model: r.model, ms: r.ms}; }
          } catch (e) { console.error('[ai] extract failed:', String(e.message || e).slice(0, 200)); }
        }
        const entries = store.hasAccount(data.accountId) ? store.listEntries(data.accountId) : [];
        return send(res, 200, {text: data.text, rows: reconcile(rows, entries), source, ai});
      }
      if (req.url === '/api/accounts') {
        if (typeof data.name !== 'string' || !data.name.trim() || data.name.trim().length > 20)
          return send(res, 400, {error: 'invalid_name'});
        const account = store.ensureAccount(data.name);
        return send(res, 200, {account, accounts: store.listAccounts(), store: store.mode});
      }
      if (req.url === '/api/ledger') {
        if (!store.hasAccount(data.accountId)) return send(res, 400, {error: 'invalid_account'});
        return send(res, 200, {entries: store.listEntries(data.accountId), store: store.mode});
      }
      if (req.url === '/api/ledger/append') {
        if (!store.hasAccount(data.accountId)) return send(res, 400, {error: 'invalid_account'});
        const list = Array.isArray(data.entries) ? data.entries : null;
        if (!list || !list.length || list.length > 200) return send(res, 400, {error: 'invalid_entries'});
        const rows = list.map(normEntry);
        if (rows.some(r => r === null)) return send(res, 400, {error: 'invalid_entries'});
        return send(res, 200, {entries: store.appendEntries(data.accountId, rows), store: store.mode});
      }
      if (req.url === '/api/ledger/clear') {
        if (!store.hasAccount(data.accountId)) return send(res, 400, {error: 'invalid_account'});
        store.clearEntries(data.accountId);
        return send(res, 200, {ok: true, entries: [], store: store.mode});
      }
      if (req.url === '/api/report') {
        const committed = store.hasAccount(data.accountId) ? store.listEntries(data.accountId)
          : (Array.isArray(data.committed) ? data.committed : []);
        return send(res, 200, reports(committed));
      }
      if (req.url === '/api/prep') {
        const weather = ['小雨', '晴', '多云', '阴', '缺报'].includes(data.weather) ? data.weather : '晴';
        const stock = Number(data.stockKg);
        if (!Number.isFinite(stock) || stock < 0 || stock > 1000) return send(res, 400, {error: 'invalid_stock'});
        if (forecastState === 'pending') {
          await Promise.race([loadForecast(), new Promise(r => setTimeout(r, 20000))]);
        }
        return send(res, 200, {...prep(weather, stock), forecast, forecastState});
      }
      return send(res, 404, {error: 'not_found'});
    } catch (e) {
      console.error('[api] internal:', String(e.stack || e.message || e).slice(0, 400));
      return send(res, 500, {error: 'internal', message: '服务内部错误，请重试；若持续失败请重启服务。'});
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = createLedgerApp();
  const port = 8720;
  app.on('error', e => { console.error('Ledger server:', e.code); process.exitCode = 1; });
  app.listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/  #18 本地语音记账`));
}
