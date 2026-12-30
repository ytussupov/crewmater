import type { Agent } from './loop.ts';
import { audit, type Db } from './db.ts';
/** Call it every minute and after every incoming message. Several copies may run together: the lease in the job row decides who works. */
export async function tick(db: Db, agent: Agent, o: { jobs?: number; budgetMs?: number } = {}) {
  const late = await db.system(t => t.q<{ workspace_id: string; id: string; job_id: string }>(`update approval_requests set state = 'expired' where state in ('pending', 'approved') and expires_at < now() returning workspace_id, id, job_id`));
  for (const a of late) await db.tx(a.workspace_id, async t => { const [j] = await t.q(`select * from jobs where id = $1 for update`, [a.job_id]); await audit(t, a.workspace_id, 'system', 'approval.expired', a.id); if (j?.state === 'WAITING_APPROVAL') await agent.move(t, j as any, 'EXECUTING', 'Срок разрешения истёк'); });
  const due = await db.system(t => t.q<{ workspace_id: string; id: string }>(`select workspace_id, id from (select workspace_id, id, wake_at, row_number() over (partition by workspace_id order by wake_at) as place from jobs where state in ('BRIEFED','PLANNING','EXECUTING') and wake_at <= now() and (lease_until is null or lease_until < now())) d order by place, wake_at limit $1`, [o.jobs ?? 5])); // one noisy company cannot take every place
  await Promise.all(due.map(j => agent.run(j.workspace_id, j.id, o.budgetMs))); return { expired: late.length, ran: due.length };
}
