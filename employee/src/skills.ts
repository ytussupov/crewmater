import { skillSchema, type Job, type Role } from './contracts.ts';
import { audit, type Tx } from './db.ts';
import { atLeast } from './policy.ts';
/** A skill the agent wrote is a proposal. It starts to steer future jobs only after a person has read it, otherwise one malicious document could teach the agent forever. */
export async function proposeSkill(t: Tx, job: Job, raw: unknown) {
  const s = skillSchema.parse(raw), [v] = await t.q(`select coalesce(max(version), 0) + 1 as v from skills where slug = $1`, [s.slug]);
  const [r] = await t.q(`insert into skills (workspace_id, slug, version, title, when_to_use, body_md, tools, source_job_id, tainted) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id, version`, [job.workspace_id, s.slug, v!.v, s.title, s.when_to_use, s.body_md, s.tools, job.id, job.tainted]);
  await audit(t, job.workspace_id, 'agent', 'skill.proposed', s.slug, { version: r!.version, tainted: job.tainted }); return r as { id: string; version: number };
}
export async function publishSkill(t: Tx, ws: string, id: string, by: { id: string; role: Role }) {
  const [s] = await t.q(`select slug, tainted from skills where id = $1 and status = 'proposed'`, [id]); if (!s) throw new Error('Навык не найден');
  if (s.tainted && !atLeast(by.role, 'admin')) throw new Error('Навык написан после чтения внешнего текста: его проверяет администратор');
  await t.q(`update skills set status = 'retired' where slug = $1 and status = 'active'`, [s.slug]); await t.q(`update skills set status = 'active', approved_by = $2 where id = $1`, [id, by.id]); await audit(t, ws, by.id, 'skill.published', s.slug);
}
/** Any shared word is enough to be a candidate; the rank decides. Postgres ranks, no model is asked. */
export const findSkills = (t: Tx, goal: string) => { const words = [...new Set(goal.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [])].slice(0, 24); return words.length ? t.q<{ slug: string; title: string; body_md: string }>(`select slug, title, body_md from skills, to_tsquery('simple', $1) q where status = 'active' and search @@ q order by ts_rank(search, q) desc limit 3`, [words.map(w => w.slice(0, Math.max(4, w.length - 2)) + ':*').join(' | ')]) : Promise.resolve([]); };
