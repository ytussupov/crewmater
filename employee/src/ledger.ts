import type { Db, Tx } from './db.ts';
import { Halt } from './contracts.ts';
/** Credits are taken before the work and the unused part comes back after it, so parallel jobs cannot overspend. */
export class Ledger {
  constructor(private db: Db) {}
  grant = (ws: string, ref: string, micro: number) => this.db.tx(ws, async t => { const [x] = await t.q(`insert into credit_ledger (workspace_id, ref, kind, amount_micro) values ($1,$2,'grant',$3) on conflict do nothing returning id`, [ws, ref, micro]); if (x) await t.q(`update workspaces set balance_micro = balance_micro + $1`, [micro]); });
  reserve = (ws: string, job: string, ref: string, micro: number) => this.db.tx(ws, async t => {
    const [j] = await t.q(`update jobs set spent_micro = spent_micro + $1 where id = $2 and spent_micro + $1 <= cap_micro returning id`, [micro, job]); if (!j) throw new Halt('Лимит кредитов на задачу закончился');
    const [w] = await t.q(`update workspaces set balance_micro = balance_micro - $1 where balance_micro >= $1 returning id`, [micro]); if (!w) throw new Halt('На счёте компании закончились кредиты');
    await t.q(`insert into credit_ledger (workspace_id, ref, kind, amount_micro, job_id) values ($1,$2,'reserve',$3,$4)`, [ws, ref, -micro, job]);
  });
  settle = (ws: string, job: string, ref: string, reserved: number, actual: number, meta: unknown = {}) => this.db.tx(ws, t => this.close(t, ws, job, ref, reserved, Math.min(actual, reserved), meta));
  private async close(t: Tx, ws: string, job: string, ref: string, reserved: number, actual: number, meta: unknown) { const back = reserved - actual; const [x] = await t.q(`insert into credit_ledger (workspace_id, ref, kind, amount_micro, job_id, meta) values ($1,$2,'settle',$3,$4,$5) on conflict do nothing returning id`, [ws, ref, back, job, JSON.stringify(meta)]); if (x && back > 0) { await t.q(`update workspaces set balance_micro = balance_micro + $1`, [back]); await t.q(`update jobs set spent_micro = spent_micro - $1 where id = $2`, [back, job]); } }
}
