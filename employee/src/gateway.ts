import type { Db } from './db.ts';
import { audit } from './db.ts';
import { decide } from './policy.ts';
import type { ToolProxy } from './proxy.ts';
import { readPass } from './sandbox.ts';
import { sha } from './util.ts';
/** The one address the cloud computer can reach. Code may read through it. Every write goes back to the loop, where a person can see it. */
export const sandboxGateway = (o: { db: Db; proxy: ToolProxy; passKey: Buffer; perJob?: number }) => async (req: Request): Promise<Response> => {
  const who = readPass(o.passKey, (req.headers.get('authorization') ?? '').replace(/^Bearer /, '')); if (!who) return Response.json({ error: 'Пропуск недействителен' }, { status: 401 });
  const b = await req.json().catch(() => null) as { tool?: string; args?: unknown } | null, op = b?.tool ? o.proxy.find(b.tool) : undefined; if (!b?.tool || !op) return Response.json({ error: 'Нет такого инструмента' }, { status: 404 });
  if (op.risk !== 'read' || decide({ risk: op.risk, tainted: false, sendsData: false }).mode !== 'auto') return Response.json({ error: 'Из кода можно только читать. Для записи вызови инструмент напрямую' }, { status: 403 });
  const ok = await o.db.tx(who.ws, async t => { const [j] = await t.q(`select id from jobs where id = $1 and state = 'EXECUTING' for update`, [who.job]); if (!j) return false; const [n] = await t.q(`select count(*)::int as n from audit_log where action = 'sandbox.call' and target = $1`, [who.job]); if (n!.n >= (o.perJob ?? 200)) return false; if (op.untrusted) await t.q(`update jobs set tainted = true where id = $1`, [who.job]); await audit(t, who.ws, 'agent', 'sandbox.call', who.job, { tool: b.tool }); return true; });
  if (!ok) return Response.json({ error: 'Задача не выполняется или лимит вызовов исчерпан' }, { status: 429 });
  const r = await o.proxy.execute({ workspace_id: who.ws, job_id: who.job, step_seq: 0, call_id: 'sandbox', tool: b.tool, args: b.args }, { idempotencyKey: sha(who.job, b) }); return Response.json(r, { status: r.ok ? 200 : 502 });
};
