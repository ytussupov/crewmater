import { createHash, randomBytes, scrypt } from 'node:crypto';
import { cfg } from './config.ts';
import type { PlanId } from './plan-list.ts';
import { Rejected } from './machine.ts';
import { same } from './session.ts';
import { mutateDoc, rawStore } from './store.ts';
import { as, type Tenant } from './tenant.ts';

export type User = { id: string; email: string; salt: string; hash: string; at: number; v: number; blocked?: boolean; from?: string; plan?: { id: PlanId; until: number }; reset?: { hash: string; until: number } };
type Book = { open: boolean; users: User[] };
const ID = 'users', EMPTY: Book = { open: true, users: [] };
const book = async () => (await rawStore().getDoc<Book>(ID))?.data ?? EMPTY;
const change = (f: (b: Book) => Book) => mutateDoc<Book>(ID, EMPTY, f, rawStore());
const derive = (password: string, salt: string) => new Promise<string>((ok, no) => scrypt(password.normalize('NFKC'), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => e ? no(e) : ok(k.toString('hex'))));
const secret = async (password: string) => { const salt = randomBytes(16).toString('hex'); return { salt, hash: await derive(password, salt) }; };
const tokenHash = (t: string) => createHash('sha256').update(t).digest('hex');

/** A plan that has run out simply stops counting: nothing has to run at midnight. */
export const asTenant = (u: User, now = Date.now()): Tenant => ({ uid: u.id, owner: false, email: u.email, ...(u.plan && u.plan.until > now ? { plan: u.plan.id } : {}) });
export const setPlan = (id: string, plan: User['plan']) => patch(id, u => ({ ...u, plan }));
export const people = book;
export const signupOpen = async () => { const b = await book(); return b.open && b.users.length < cfg.maxUsers; };
export const findUser = async (id: string) => (await book()).users.find(u => u.id === id);

export async function signUp(email: string, password: string, from?: string): Promise<User> {
  const u: User = { id: 'u' + randomBytes(5).toString('hex'), email, ...await secret(password), at: Date.now(), v: 1, ...(from ? { from } : {}) };
  await change(b => {
    if (!b.open) throw new Rejected('Регистрация сейчас закрыта');
    if (b.users.length >= cfg.maxUsers) throw new Rejected('Свободных мест пока нет. Попробуйте позже');
    if (b.users.some(x => x.email === email)) throw new Rejected('Аккаунт с этой почтой уже есть. Войдите');
    return { ...b, users: [...b.users, u] };
  });
  return u;
}
export async function checkPassword(email: string, password: string): Promise<User | null> {
  const u = (await book()).users.find(x => x.email === email);
  const h = await derive(password, u?.salt ?? '00'); // the same work for an unknown email, so timing tells nothing
  return u && !u.blocked && same(h, u.hash) ? u : null;
}
const patch = async (id: string, f: (u: User) => User) => { let out: User | undefined; await change(b => ({ ...b, users: b.users.map(u => u.id === id ? out = f(u) : u) })); return out; };
/** A new version number ends every session of this person. */
export async function setPassword(id: string, password: string) { const s = await secret(password); return patch(id, ({ reset: _, ...u }) => ({ ...u, ...s, v: u.v + 1 })); }
export const setBlocked = (id: string, blocked: boolean) => patch(id, u => ({ ...u, blocked, v: u.v + 1 }));
export const setOpen = (open: boolean) => change(b => ({ ...b, open }));
export async function resetLink(id: string) { const t = randomBytes(24).toString('base64url'); return await patch(id, u => ({ ...u, reset: { hash: tokenHash(t), until: Date.now() + 864e5 } })) ? t : null; }
export async function useReset(token: string, password: string) {
  const h = tokenHash(token), ok = (u: User) => !!u.reset && u.reset.until > Date.now() && same(u.reset.hash, h), u = (await book()).users.find(ok);
  if (!u) throw new Rejected('Ссылка устарела или уже использована');
  const s = await secret(password); let out: User | undefined;
  await change(b => ({ ...b, users: b.users.map(x => { if (x.id !== u.id) return x; if (!ok(x)) throw new Rejected('Ссылка устарела или уже использована'); const { reset: _, ...r } = x; return out = { ...r, ...s, v: r.v + 1 }; }) }));
  return out!;
}
/** Data first: if something fails half-way, the account is still there and can be deleted again. */
export async function removeUser(id: string) { if (!/^u[0-9a-f]{10}$/.test(id)) throw new Rejected('Такого аккаунта нет'); await patch(id, u => ({ ...u, blocked: true, v: u.v + 1 })); await rawStore().dropTenant(id); await change(b => ({ ...b, users: b.users.filter(u => u.id !== id) })); }
/** Runs something for everyone who has data: the cron needs this. */
export async function forEveryone(f: (t: Tenant) => Promise<unknown>, owner: Tenant) { for (const t of [owner, ...(await book()).users.filter(u => !u.blocked).map(u => asTenant(u))]) await as(t, () => f(t)).catch(e => console.error('tenant', t.uid, (e as Error).message)); }
