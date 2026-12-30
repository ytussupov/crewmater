import type { ToolCallRequest, ToolResult } from './contracts.ts';
import type { Connector, Op } from './connectors.ts';
import type { Db } from './db.ts';
import { audit } from './db.ts';
import { sha } from './util.ts';
import type { Vault } from './vault.ts';

const LIMIT = 1_000_000, FOR_MODEL = 20_000;
/** The only place where a secret and the network meet. The model and the sandbox get data, never a token. */
export class ToolProxy {
  private map = new Map<string, { c: Connector; op: Op }>();
  constructor(private db: Db, private vault: Vault, connectors: Connector[], private http: typeof fetch = fetch, private timeoutMs = 20_000) { for (const c of connectors) for (const [n, op] of Object.entries(c.ops)) this.map.set(`${c.id}__${n}`, { c, op }); }
  find = (tool: string) => this.map.get(tool)?.op;
  async available(ws: string) { const live = new Set((await this.db.tx(ws, t => t.q(`select connector from oauth_connections where revoked_at is null`))).map(r => r.connector)); return [...this.map].filter(([, x]) => live.has(x.c.id)).map(([name, x]) => ({ name, op: x.op })); }

  /** Policy is checked by the caller; `approval` proves the decision for these exact arguments and is spent here, once. */
  async execute(r: ToolCallRequest, o: { idempotencyKey: string; approvalId?: string }): Promise<ToolResult> {
    const x = this.map.get(r.tool); if (!x) return { ok: false, error: 'Нет такого инструмента', retryable: false };
    const parsed = x.op.input.safeParse(r.args); if (!parsed.success) return { ok: false, error: 'Аргументы: ' + parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ').slice(0, 500), retryable: false };
    const secret = await this.db.tx(r.workspace_id, async t => {
      if (o.approvalId) { const used = await t.q(`update approval_requests set state = 'consumed' where id = $1 and job_id = $2 and step_seq = $3 and state = 'approved' and args_hash = $4 and expires_at > now() returning id`, [o.approvalId, r.job_id, r.step_seq, sha(r.tool, r.args)]); if (!used.length) return { denied: true as const }; }
      await audit(t, r.workspace_id, 'agent', 'tool.call', r.tool, { job: r.job_id, seq: r.step_seq, args_hash: sha(r.tool, r.args), approval: o.approvalId });
      return { value: await this.vault.load(t, r.workspace_id, x.c.id) };
    });
    if ('denied' in secret) return { ok: false, error: 'Разрешение не подходит к этому действию или уже использовано', retryable: false };
    if (!secret.value) return { ok: false, error: `Сервис ${x.c.id} не подключён`, retryable: false };
    const q = x.op.build(parsed.data), url = new URL(q.path, x.c.origin); if (url.origin !== x.c.origin) return { ok: false, error: 'Чужой адрес', retryable: false };
    for (const [k, v] of Object.entries(q.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
    const write = x.op.risk !== 'read', clean = (s: string) => s.replaceAll(secret.value!, '[секрет]');
    let res: Response;
    try {
      res = await this.http(url, { method: q.method, redirect: 'manual', signal: AbortSignal.timeout(this.timeoutMs), headers: { ...x.c.headers, ...x.c.auth(secret.value), ...(q.json !== undefined ? { 'content-type': 'application/json' } : q.form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...(x.op.idempotent ? { 'idempotency-key': o.idempotencyKey } : {}) }, body: q.json !== undefined ? JSON.stringify(q.json) : q.form ? new URLSearchParams(q.form) : undefined });
    } catch (e) { // the request may have arrived: a write is not repeated blindly
      return { ok: false, error: clean(`Сеть: ${(e as Error).name}`), retryable: !write || !!x.op.idempotent, unknownOutcome: write && !x.op.idempotent };
    }
    const body = clean(await readCapped(res));
    if (!res.ok) return { ok: false, error: `${x.c.id} ответил ${res.status}: ${body.slice(0, 300)}`, retryable: res.status === 429 || res.status >= 500 && (!write || !!x.op.idempotent), unknownOutcome: res.status >= 500 && write && !x.op.idempotent };
    let data: unknown = null; try { data = body ? JSON.parse(body) : null; if (x.op.pick) data = x.op.pick(data); } catch { return { ok: false, error: 'Сервис вернул неожиданный ответ', retryable: false, unknownOutcome: write }; }
    const text = JSON.stringify(data) ?? 'null'; return { ok: true, untrusted: !!x.op.untrusted, data: text.length > FOR_MODEL ? { truncated: true, text: text.slice(0, FOR_MODEL) } : data };
  }
}
async function readCapped(r: Response) { const parts: Uint8Array[] = []; let n = 0; if (r.body) for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) { n += c.length; if (n > LIMIT) break; parts.push(c); } return Buffer.concat(parts).toString('utf8'); }
