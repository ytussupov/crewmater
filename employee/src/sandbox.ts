import { createHmac, timingSafeEqual } from 'node:crypto';
/** The agent's own computer. One per workspace, sleeps between jobs. */
export interface Sandbox { run(ws: string, cmd: { lang: 'bash' | 'python' | 'node'; code: string }, o: { timeoutMs: number; env: Record<string, string> }): Promise<{ exit: number; stdout: string; stderr: string; timedOut: boolean; seconds: number }> }

/** What the sandbox holds instead of keys: a pass to the proxy for one job, for a few minutes. */
export const mintPass = (key: Buffer, p: { ws: string; job: string; exp: number }) => { const b = Buffer.from(JSON.stringify(p)).toString('base64url'); return `${b}.${createHmac('sha256', key).update(b).digest('base64url')}`; };
export function readPass(key: Buffer, pass: string, now = Date.now()): { ws: string; job: string } | null { const [b = '', s = ''] = pass.split('.'), want = createHmac('sha256', key).update(b).digest(), got = Buffer.from(s, 'base64url'); if (got.length !== want.length || !timingSafeEqual(got, want)) return null; const p = JSON.parse(Buffer.from(b, 'base64url').toString()); return p.exp > now ? { ws: p.ws, job: p.job } : null; }
