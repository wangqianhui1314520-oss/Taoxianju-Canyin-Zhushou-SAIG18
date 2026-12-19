// #18 AI 兜底抽取：DeepSeek deepseek-flash（OpenAI 兼容接口）。
// 只在本地规则解析 0 行时调用。模型只负责「听懂话、填字段」：品名 / 数量 / 话里说到的钱；
// 日期、口径（一共/又）、金额一律由程序按原话关键词与单价表判定、计算，不采信模型算的钱。
// 密钥只从环境变量 DEEPSEEK_API_KEY 或本机当前用户的 DPAPI 文件读取，不进仓库、不进前端。
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';

export const AI_MODEL = 'deepseek-flash';
const URL = 'https://api.deepseek.com/v1/chat/completions';

// 与 #21 共用同一份本机凭据（%LOCALAPPDATA%\SAIG\Taoxianju\deepseek.dpapi），不进项目目录
export function deepseekKey() {
  const env = (process.env.DEEPSEEK_API_KEY || '').trim();
  if (env) return env;
  if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) return '';
  const path = join(process.env.LOCALAPPDATA, 'SAIG', 'Taoxianju', 'deepseek.dpapi');
  if (!existsSync(path)) return '';
  const ps = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const r = spawnSync(ps, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
    "$ErrorActionPreference='Stop'; $v=ConvertTo-SecureString ([IO.File]::ReadAllText($env:DS_CRED_PATH)); try {[Console]::Write([Net.NetworkCredential]::new('', $v).Password)} finally {$v.Dispose()}"],
    {env: {SystemRoot: process.env.SystemRoot, USERPROFILE: process.env.USERPROFILE, LOCALAPPDATA: process.env.LOCALAPPDATA,
      DS_CRED_PATH: path, PSModulePath: join(ps, '..', 'Modules')}, encoding: 'utf8', windowsHide: true, timeout: 6000});
  return r.status === 0 ? r.stdout.trim() : '';
}

const SALE_NAMES = ['鱼籽炸酱面', '芝麻热干面', '五香卤蛋'];
const BUY_NAMES = ['鸡蛋', '芝麻酱', '葱花', '香葱', '面条', '鲜面', '醋', '食用油', '鱼籽'];
const BUY_ALIAS = {香葱: '葱花'};

const SYSTEM = `你是小餐馆的记账抽取器。把店主的一句话抽成 JSON。只输出 JSON，不要解释。
每个「卖」或「买」各占一行，一句话可以有多行。字段：
- kind: 卖东西="sale"；买原料="buy"
- name: sale 只能从 ["鱼籽炸酱面","芝麻热干面","五香卤蛋"] 里选，说不清就 null；buy 只能从 ["鸡蛋","芝麻酱","葱花","香葱","面条","鲜面","醋","食用油","鱼籽"] 里选
- qty: 数量数字（八十=80，两袋=2，三十一个=31），没说就 null
- unit: 碗/个/斤/袋/克 等，没说就 null
- cents: 只填这句话里说到的钱，单位是分：46块5=4650，八块八=880，32块5=3250；没说就 null
- sale 的 cents 永远是 null；不要自己算任何金额，不要输出 amount / mode / day 字段
例1：今天鱼籽面一共卖了八十碗，进鸡蛋花了四十六块
{"rows":[{"kind":"sale","name":"鱼籽炸酱面","qty":80,"unit":"碗","cents":null},{"kind":"buy","name":"鸡蛋","qty":null,"unit":null,"cents":4600}]}
例2：昨天进了两袋芝麻酱，每袋32块5
{"rows":[{"kind":"buy","name":"芝麻酱","qty":2,"unit":"袋","cents":3250}]}
例3：鱼籽炸酱面八十碗，鸡蛋四十六块
{"rows":[{"kind":"sale","name":"鱼籽炸酱面","qty":80,"unit":"碗","cents":null},{"kind":"buy","name":"鸡蛋","qty":null,"unit":null,"cents":4600}]}
例4：又卖了5碗热干面
{"rows":[{"kind":"sale","name":"芝麻热干面","qty":5,"unit":"碗","cents":null}]}
例5：卤蛋三十一个，葱花八块八
{"rows":[{"kind":"sale","name":"五香卤蛋","qty":31,"unit":"个","cents":null},{"kind":"buy","name":"葱花","qty":null,"unit":null,"cents":880}]}
例6：热干面十碗
{"rows":[{"kind":"sale","name":"芝麻热干面","qty":10,"unit":"碗","cents":null}]}`;

function num(v) {
  if (v === null || v === undefined || typeof v === 'boolean') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
const dayOf = t => (t.includes('前天') ? -2 : (t.includes('昨天') || t.includes('昨日')) ? -1 : 0);
const saleMode = t => (['一共', '总共', '共计'].some(k => t.includes(k)) ? 'total'
  : ['又', '另', '再', '还', '补', '刚'].some(k => t.includes(k)) ? 'add' : 'unknown');

// 只接受白名单字段：金额只收 cents（话里说到的钱）；日期/口径一律由程序按原话判定
export function cleanRows(data, text = '') {
  const list = Array.isArray(data) ? data : (data && Array.isArray(data.rows) ? data.rows : (data && data.kind ? [data] : []));
  const out = [];
  for (const r of list) {
    if (!r || typeof r !== 'object') continue;
    const kind = r.kind === 'sale' || r.kind === 'buy' ? r.kind : null;
    if (!kind) continue;
    let name = typeof r.name === 'string' ? r.name : null;
    let mode;
    if (kind === 'sale') {
      name = SALE_NAMES.includes(name) ? name : null;
      mode = saleMode(text);
    } else {
      name = BUY_NAMES.includes(name) ? (BUY_ALIAS[name] || name) : null;
      if (!name) continue;                       // 买了什么说不清：不入账，交给人工
      mode = text.includes('每') ? 'each' : 'sum';
    }
    let qty = num(r.qty);
    if (qty !== null && Number.isInteger(qty)) qty = Math.trunc(qty);
    let cents = num(r.cents);
    cents = cents === null ? null : Math.round(cents);
    if (kind === 'sale') cents = null;            // 销售金额只能由程序按单价×数量算
    if (qty === null && cents === null) continue;
    const unit = typeof r.unit === 'string' && r.unit.length <= 2 ? r.unit : null;
    out.push({day: dayOf(text), kind, name, mode, qty, unit, cents});
  }
  return out;
}

export async function extract(text, {key = deepseekKey(), transport = fetch} = {}) {
  if (!key) return {rows: [], error: 'no_key'};
  const t0 = Date.now();
  const res = await transport(URL, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + key},
    body: JSON.stringify({
      model: AI_MODEL, stream: false, max_tokens: 400,
      thinking: {type: 'disabled'}, response_format: {type: 'json_object'},
      messages: [{role: 'system', content: SYSTEM}, {role: 'user', content: '店主的话：' + text}],
    }),
  });
  if (!res.ok) throw new Error('upstream_' + res.status);
  const raw = await res.json();
  const content = raw?.choices?.[0]?.message?.content ?? '';
  const a = content.indexOf('{'), b = content.lastIndexOf('}');
  let rows = [];
  if (a >= 0 && b > a) {
    try { rows = cleanRows(JSON.parse(content.slice(a, b + 1)), text); } catch { rows = []; }
  }
  return {rows, model: raw?.model || AI_MODEL, ms: Date.now() - t0, tokens: raw?.usage?.total_tokens ?? null};
}