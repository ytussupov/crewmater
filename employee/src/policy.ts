import type { ApprovalPolicy, Risk, Role, Verdict } from './contracts.ts';

export const DEFAULT_POLICY: ApprovalPolicy = {
  read:         { mode: 'auto',    min_role: 'member', four_eyes: false, ttl_minutes: 0 },
  reversible:   { mode: 'auto',    min_role: 'member', four_eyes: false, ttl_minutes: 1440 },
  external:     { mode: 'approve', min_role: 'member', four_eyes: false, ttl_minutes: 1440 },
  irreversible: { mode: 'approve', min_role: 'admin',  four_eyes: false, ttl_minutes: 240 },
  financial:    { mode: 'approve', min_role: 'admin',  four_eyes: true,  ttl_minutes: 60 },
};
const RANK: Record<Role, number> = { member: 0, admin: 1, owner: 2 };
export const atLeast = (r: Role, min: Role) => RANK[r] >= RANK[min];

/** Pure function of declared facts. No text from the model or from a document takes part in it. */
export function decide(o: { risk: Risk | undefined; tainted: boolean; sendsData: boolean; policy?: ApprovalPolicy }): Verdict {
  if (!o.risk) return { mode: 'deny', why: 'Инструмент без описанного риска не запускается' };
  const p = (o.policy ?? DEFAULT_POLICY)[o.risk], floor = DEFAULT_POLICY[o.risk];
  // A workspace may tighten the rules. It cannot switch off approval for money, deletion or messages to outsiders.
  const mode = floor.mode === 'approve' ? 'approve' : p.mode, min_role = atLeast(p.min_role, floor.min_role) ? p.min_role : floor.min_role;
  if (mode === 'approve') return { mode, min_role, four_eyes: p.four_eyes || floor.four_eyes, ttl_minutes: Math.min(p.ttl_minutes || floor.ttl_minutes, floor.ttl_minutes || 1440), why: { read: 'Правило компании', reversible: 'Правило компании', external: 'Увидят люди за пределами компании', irreversible: 'Нельзя отменить', financial: 'Движение денег' }[o.risk] };
  // After reading text written by strangers, a write that carries data out could be the stranger's idea.
  if (o.tainted && o.sendsData && o.risk !== 'read') return { mode: 'approve', min_role: 'member', four_eyes: false, ttl_minutes: 1440, why: 'Агент читал внешний текст, а действие передаёт данные' };
  return { mode: 'auto' };
}
