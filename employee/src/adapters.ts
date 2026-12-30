/** Outside services. Not covered by the tests: they need real accounts. */
import { ALL_TRAFFIC, CommandExitError, Sandbox as E2B, TimeoutError } from 'e2b';
import type { Model, ModelReply, Tier } from './contracts.ts';
import type { Sandbox } from './sandbox.ts';

/** One Firecracker machine per workspace. It sleeps between jobs and can reach nothing but the proxy. */
export const e2bSandbox = (o: { apiKey: string; proxyHost: string; idOf(ws: string): Promise<string | null>; remember(ws: string, id: string): Promise<void> }): Sandbox => ({
  async run(ws, cmd, { timeoutMs, env }) {
    const known = await o.idOf(ws), box = known ? await E2B.connect(known, { apiKey: o.apiKey, timeoutMs: timeoutMs + 60_000 }) : await E2B.create({ apiKey: o.apiKey, timeoutMs: timeoutMs + 60_000, metadata: { workspace: ws }, network: { denyOut: [ALL_TRAFFIC], allowOut: [o.proxyHost] } }); if (!known) await o.remember(ws, box.sandboxId);
    const file = `/tmp/run.${{ bash: 'sh', python: 'py', node: 'mjs' }[cmd.lang]}`, bin = { bash: 'bash', python: 'python3', node: 'node' }[cmd.lang], t0 = Date.now(); await box.files.write(file, cmd.code);
    const done = (exit: number, stdout: string, stderr: string, timedOut = false) => ({ exit, stdout, stderr, timedOut, seconds: (Date.now() - t0) / 1000 });
    try { const r = await box.commands.run(`${bin} ${file}`, { timeoutMs, envs: env }); return done(r.exitCode, r.stdout, r.stderr); } catch (e) { if (e instanceof CommandExitError) return done(e.exitCode, e.stdout, e.stderr); if (e instanceof TimeoutError) return done(-1, '', '', true); throw e; } finally { await box.pause().catch(() => {}); }
  },
});
/** Any provider with the Messages format, for example Vercel AI Gateway. Prices are micro-credits per token, set by you. */
export const messagesModel = (o: { url: string; key: string; tiers: Record<Tier, { model: string; in: number; out: number }> }): Model => ({
  price: t => o.tiers[t],
  async complete({ tier, ...body }) { const r = await fetch(o.url, { method: 'POST', signal: AbortSignal.timeout(85_000), headers: { authorization: `Bearer ${o.key}`, 'content-type': 'application/json', 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: o.tiers[tier].model, ...body }) }); if (!r.ok) throw new Error(`модель ответила ${r.status}`); return await r.json() as ModelReply; },
});
/** node-postgres pool → the interface src/db.ts needs. */
type Pool = { connect(): Promise<{ query(sql: string, args?: any[]): Promise<{ rows: any[] }>; release(broken?: boolean): void }> };
export const pgPool = (pool: Pool) => ({ async transaction<T>(f: (t: { query(sql: string, args?: any[]): Promise<{ rows: any[] }> }) => Promise<T>): Promise<T> { const c = await pool.connect(); let bad = false; try { await c.query('begin'); const r = await f(c); await c.query('commit'); return r; } catch (e) { await c.query('rollback').catch(() => { bad = true; }); throw e; } finally { c.release(bad); } } });
