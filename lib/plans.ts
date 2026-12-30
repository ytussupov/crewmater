/** Selling without a payment provider: the customer orders, pays the way the owner wrote, the owner confirms that the money came. */
import { randomBytes } from 'node:crypto';
import { Rejected } from './machine.ts';
import { PLAN_DAYS, PLANS, type PlanId } from './plan-list.ts';
import { mutateDoc, rawStore } from './store.ts';
import { sendText, telegramOn } from './telegram.ts';
import { as, isOwner, OWNER, tenant } from './tenant.ts';
import { findUser, people, setPlan } from './users.ts';
export { PLANS };

export type Order = { id: string; uid: string; email: string; plan: PlanId; kzt: number; at: number; state: 'new' | 'paid' | 'no'; doneAt?: number };
export type Pay = { text: string; contact: string };
const change = <T>(f: (l: Order[]) => Order[], after?: (l: Order[]) => T) => mutateDoc<Order[]>('orders', [], l => f(l).slice(-3000), rawStore()).then(l => after?.(l));
export const orders = async () => (await rawStore().getDoc<Order[]>('orders'))?.data ?? [];
export const getPay = async (): Promise<Pay> => (await rawStore().getDoc<Pay>('pay'))?.data ?? { text: '', contact: '' };
const onlyOwner = () => { if (!isOwner()) throw new Rejected('Это может только владелец сайта'); };
export async function setPay(p: Pay) { onlyOwner(); await mutateDoc<Pay>('pay', { text: '', contact: '' }, () => p, rawStore()); }

export const money = (n: number) => n.toLocaleString('ru-RU').replace(/\s/g, ' ') + ' ₸';
export const planText = (o: Order) => `Оплата тарифа «${PLANS[o.plan].name}»: ${money(o.kzt)}\nПокупатель: ${o.email}\nНомер заказа: ${o.id}`;
export async function order(plan: PlanId): Promise<Order> {
  const t = tenant(); if (t.owner) throw new Rejected('Вы владелец, вам тариф не нужен'); if (!(await getPay()).text) throw new Rejected('Продажи ещё не открыты: владелец не добавил реквизиты');
  let out!: Order; await change(l => { const old = l.find(o => o.uid === t.uid && o.state === 'new'), kzt = PLANS[plan].kzt; out = old ? { ...old, plan, kzt } : { id: randomBytes(4).toString('hex').toUpperCase(), uid: t.uid, email: t.email, plan, kzt, at: Date.now(), state: 'new' }; return old ? l.map(o => o.id === old.id ? out : o) : [...l, out]; });
  await as(OWNER, async () => { if (await telegramOn()) await sendText(`Новый заказ.\n${planText(out)}\n\nНажимайте «Оплата пришла», только когда увидите деньги у себя.`, [[{ text: 'Оплата пришла', callback_data: `paid:${out.id}` }, { text: 'Отклонить', callback_data: `unpaid:${out.id}` }]]); }).catch(e => console.error('order', (e as Error).message));
  return out;
}
/** Closes an order once. The same order can never add the days twice. */
export async function settle(id: string, paid: boolean): Promise<Order> {
  onlyOwner(); const now = (await orders()).find(o => o.id === id); if (paid && now && !await findUser(now.uid)) throw new Rejected('Аккаунт покупателя удалён, тариф включать некому');
  let hit: Order | undefined; await change(l => l.map(o => { if (o.id !== id) return o; if (o.state !== 'new') throw new Rejected('Этот заказ уже закрыт'); return hit = { ...o, state: paid ? 'paid' : 'no', doneAt: Date.now() }; })); if (!hit) throw new Rejected('Заказ не найден');
  if (!paid) return hit; const u = await findUser(hit.uid); if (!u) throw new Rejected('Аккаунт покупателя удалён');
  const live = u.plan && u.plan.until > Date.now() ? u.plan.until : Date.now(); await setPlan(u.id, { id: hit.plan, until: live + PLAN_DAYS * 864e5 });
  await as({ uid: u.id, owner: false, email: u.email }, async () => { if (await telegramOn()) await sendText(`Оплата получена, тариф «${PLANS[hit!.plan].name}» включён. Спасибо!`); }).catch(() => {}); return hit;
}
export const myOrder = async () => { const { uid } = tenant(); return (await orders()).findLast(o => o.uid === uid && o.state === 'new') ?? null; };
const active = async (now = Date.now()) => (await people()).users.filter(u => u.plan && u.plan.until > now && !u.blocked);
/** Paying customers bring their own share of the AI budget. */
export const paidBudget = async () => (await active()).reduce((a, u) => a + PLANS[u.plan!.id].monthUsd, 0);
export async function revenue(now = Date.now()) { const l = (await orders()).filter(o => o.state === 'paid'), a = await active(now); return { total: l.reduce((s, o) => s + o.kzt, 0), month: l.filter(o => o.doneAt! > now - 30 * 864e5).reduce((s, o) => s + o.kzt, 0), paying: a.length, mrr: a.reduce((s, u) => s + PLANS[u.plan!.id].kzt, 0) }; }
