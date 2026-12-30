/** Whose data the current request works with. Every read and write of user data goes through this. */
import type { PlanId } from './plan-list.ts';
import { AsyncLocalStorage } from 'node:async_hooks';

export type Tenant = { uid: string; owner: boolean; email: string; plan?: PlanId };
export const OWNER: Tenant = { uid: 'main', owner: true, email: '' };
const g = globalThis as { __scTenant?: AsyncLocalStorage<Tenant> }, als = g.__scTenant ??= new AsyncLocalStorage<Tenant>();

/** Throws when nobody is set: a forgotten context must fail, not fall back to someone's account. */
export function tenant(): Tenant {
  const t = als.getStore() ?? (process.env.SHADOWCUT_TEST_OWNER ? OWNER : undefined);
  if (!t) throw new Error('Не определён пользователь запроса');
  return t;
}
export const as = <T>(t: Tenant, f: () => T): T => als.run(t, f);
/** For work that continues after the answer: remembers the user it belongs to. */
export const keep = <T>(f: () => T): (() => T) => { const t = tenant(); return () => als.run(t, f); };
export const isOwner = () => tenant().owner;
