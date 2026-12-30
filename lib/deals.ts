/** Bookings and orders. One document holds the price list, the week and every deal, so a place or a piece of stock cannot be sold twice.
 *  The model only says what the customer wants. Free time, sums, stock and statuses are decided here. */
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { cfg } from './config.ts';
import { Rejected } from './machine.ts';
import { mutateDoc, store } from './store.ts';

export const KINDS = { time: 'Услуга по записи', day: 'На день: прокат, тур, место', goods: 'Товар' } as const;
const hm = /^([01]\d|2[0-3]):[0-5]\d$/, dayRe = /^\d{4}-\d\d-\d\d$/;
export const itemSchema = z.object({ name: z.string().trim().min(1, 'Назовите услугу или товар').max(80), kind: z.enum(['time', 'day', 'goods']), price: z.number().min(0).max(1e8), minutes: z.number().int().min(5).max(1440).default(60), stock: z.number().int().min(0).max(1e6).nullable().default(null), note: z.string().trim().max(300).default(''), on: z.boolean().default(true) });
export type Item = z.infer<typeof itemSchema> & { id: string };
export const weekSchema = z.array(z.object({ from: z.string().regex(hm), to: z.string().regex(hm) }).nullable()).length(7); // 0 is Sunday
export const setupSchema = z.object({ week: weekSchema, places: z.number().int().min(1).max(100), off: z.array(z.string().regex(dayRe)).max(60), confirm: z.boolean(), remind: z.boolean() });
export type Setup = z.infer<typeof setupSchema>;
export type Status = 'new' | 'ok' | 'ready' | 'done' | 'cancel';
export type Deal = { id: string; n: number; dialog: string; name: string; contact: string; lines: { id: string; name: string; price: number; qty: number }[]; total: number; kind: Item['kind']; day?: string; at?: number; end?: number; note: string; status: Status; made: number; reminded?: boolean };
type Book = Setup & { items: Item[]; deals: Deal[]; n: number };
const day = { from: '10:00', to: '20:00' }, NONE: Book = { items: [], deals: [], n: 0, week: [null, day, day, day, day, day, day], places: 1, off: [], confirm: true, remind: true };
export const getBook = async (): Promise<Book> => ({ ...NONE, ...(await store().getDoc<Book>('book'))?.data });
const change = (f: (b: Book) => Book) => mutateDoc<Book>('book', NONE, b => f({ ...NONE, ...b }));

/* ---------- price list and week ---------- */
const newId = () => 'i' + randomBytes(3).toString('hex');
export async function addItems(l: z.input<typeof itemSchema>[]) { const add = l.map(x => ({ ...itemSchema.parse(x), id: newId() })); await change(b => { const have = new Map(b.items.map(i => [i.name.toLowerCase(), i])), items = [...b.items]; for (const a of add) { const old = have.get(a.name.toLowerCase()); if (old) items[items.findIndex(i => i.id === old.id)] = { ...a, id: old.id }; else { items.push(a); have.set(a.name.toLowerCase(), a); } } if (items.length > 150) throw new Rejected('Не больше 150 позиций'); return { ...b, items }; }); return add; }
export const editItem = (id: string, p: Partial<Omit<Item, 'id'>>) => change(b => ({ ...b, items: b.items.map(i => i.id === id ? { ...i, ...p } : i) }));
export const dropItem = (id: string) => change(b => ({ ...b, items: b.items.filter(i => i.id !== id) }));
export const saveSetup = (p: Partial<Setup>) => { if (p.week?.some(d => d && d.from >= d.to)) throw new Rejected('Время закрытия должно быть позже открытия'); return change(b => ({ ...b, ...p })); };

/* ---------- time ---------- */
const offset = (t: number) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: cfg.timezone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t).map(x => [x.type, x.value])); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(t / 6e4) * 6e4; };
export const at = (date: string, time: string) => { const w = Date.parse(`${date}T${time}:00Z`), t = w - offset(w); return w - offset(t); };
export const dayOf = (t: number) => new Date(t + offset(t)).toISOString().slice(0, 10);
const clock = (t: number) => new Date(t + offset(t)).toISOString().slice(11, 16), weekday = (d: string) => new Date(d + 'T00:00:00Z').getUTCDay(), realDay = (d: string) => dayRe.test(d) && !Number.isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
export const sayDay = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('ru-RU', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
export const tenge = (n: number) => `${n.toLocaleString('ru-RU').replace(/[\u00a0\u202f]/g, ' ')} ₸`;
const live = (d: Deal) => d.status !== 'cancel', open = (b: Book, d: string) => b.off.includes(d) ? null : b.week[weekday(d)], plus = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
/** Free starts of one day. All services share the same people, so `places` is counted across all of them. */
export function freeTimes(b: Book, i: Item, d: string, now = Date.now(), skip = ''): string[] {
  const w = open(b, d); if (!w || !realDay(d)) return []; const end = at(d, w.to), busy = b.deals.filter(x => live(x) && x.kind === 'time' && x.id !== skip && x.at! < end && x.end! > at(d, w.from)), out: string[] = [];
  for (let t = at(d, w.from); t + i.minutes * 6e4 <= end; t += 30 * 6e4) { const e = t + i.minutes * 6e4; if (t < now + 30 * 6e4) continue; const edges = [t, ...busy.map(x => x.at!).filter(x => x > t && x < e)]; if (edges.every(m => busy.filter(x => x.at! <= m && x.end! > m).length < b.places)) out.push(clock(t)); } return out;
}
/** How many are left: of goods in all, of a rental or a tour on that day. null means nobody counts them. */
export const left = (b: Book, i: Item, d?: string, skip = '') => i.stock === null ? null : i.kind === 'goods' ? i.stock : i.stock - b.deals.filter(x => live(x) && x.kind === 'day' && x.day === d && x.id !== skip).flatMap(x => x.lines).filter(l => l.id === i.id).reduce((a, l) => a + l.qty, 0);

/* ---------- what a customer may ask for ---------- */
export const actSchema = z.object({ do: z.enum(['none', 'free', 'sum', 'book', 'cancel', 'move']), items: z.array(z.object({ id: z.string().max(12), qty: z.number().int().min(1).max(1000) })).max(12), date: z.string().max(10), time: z.string().max(5), deal: z.number().int().min(0), note: z.string().max(300) });
export type Act = z.infer<typeof actSchema>;
type Who = { dialog: string; name: string; contact: string };
export const describe = (d: Deal) => `№${d.n}: ${d.lines.map(l => l.qty > 1 ? `${l.name} × ${l.qty}` : l.name).join(', ')}${d.at ? `, ${sayDay(d.day!)} в ${clock(d.at)}` : d.day ? `, ${sayDay(d.day)}` : ''}, ${tenge(d.total)}`;
export const LABEL: Record<Status, string> = { new: 'ждёт подтверждения', ok: 'подтверждён', ready: 'готов', done: 'завершён', cancel: 'отменён' };
export const menu = (b: Book) => b.items.filter(i => i.on).map(i => `[${i.id}] ${i.name}: ${i.price ? tenge(i.price) : 'цена по запросу'}. ${i.kind === 'time' ? `Услуга, ${i.minutes} минут, по записи` : i.kind === 'day' ? 'Бронь на день' : 'Товар'}${i.kind === 'goods' && i.stock !== null ? i.stock > 0 ? `, в наличии ${i.stock}` : ', нет в наличии' : ''}${i.note ? `. ${i.note}` : ''}`).join('\n');
const pick = (b: Book, a: Act) => { const l = a.items.map(x => ({ i: b.items.find(i => i.id === x.id && i.on), qty: x.qty })); return l.length && l.every(x => x.i) ? l as { i: Item; qty: number }[] : null; };

function build(b: Book, a: Act, who: Who, now: number, old?: Deal): Deal | string {
  const l = pick(b, a); if (!l) return 'Не создано: не понял, что именно выбрать. Уточни позицию из списка.'; const kind = l[0].i.kind; if (l.some(x => x.i.kind !== kind)) return 'Не создано: услугу и товар оформляй отдельно, одно за другим.';
  if (l.some(x => !x.i.price)) return 'Не создано: у позиции цена по запросу. Собери пожелания, назовёт цену человек: поставь human: true.';
  let when: Pick<Deal, 'day' | 'at' | 'end'> = {}, total = l.reduce((s, x) => s + x.i.price * x.qty, 0);
  if (kind === 'time') {
    if (l.some(x => x.qty > 1)) return 'Не создано: на каждого человека нужна отдельная запись.'; if (!realDay(a.date)) return 'Не создано: спроси, на какой день.'; const minutes = l.reduce((s, x) => s + x.i.minutes, 0), free = freeTimes(b, { ...l[0].i, minutes }, a.date, now, old?.id);
    if (!hm.test(a.time) || !free.includes(a.time)) return `Не создано: ${hm.test(a.time) ? `${a.time} занято или не подходит` : 'время не выбрано'}. ${freeText(b, { ...l[0].i, minutes }, a.date, now)}`; const t = at(a.date, a.time); when = { day: a.date, at: t, end: t + minutes * 6e4 };
  } else if (kind === 'day' || a.date) {
    if (!realDay(a.date) || a.date < dayOf(now)) return 'Не создано: спроси дату, она должна быть не в прошлом.'; if (kind === 'day' && !open(b, a.date)) return `Не создано: ${sayDay(a.date)} не работаем.`; when = { day: a.date };
  }
  const need = new Map<string, number>(); for (const x of l) need.set(x.i.id, (need.get(x.i.id) ?? 0) + x.qty); for (const x of l) if (x.i.kind !== 'time') { const n = left(b, x.i, a.date, old?.id); if (n !== null && need.get(x.i.id)! > n) return `Не создано: «${x.i.name}» осталось ${Math.max(0, n)}${kind === 'day' ? ' на этот день' : ''}.`; }
  if (!who.contact) return 'Не создано: нет телефона. Попроси имя и телефон одним сообщением.'; if (!who.name) return 'Не создано: нет имени. Спроси, на чьё имя.'; if (total > 1e9) total = 1e9;
  return { id: old?.id ?? randomBytes(5).toString('hex'), n: old?.n ?? b.n + 1, ...who, lines: l.map(x => ({ id: x.i.id, name: x.i.name, price: x.i.price, qty: x.qty })), total, kind, ...when, note: a.note.trim(), status: kind === 'goods' || !b.confirm ? 'new' : 'ok', made: old?.made ?? now };
}
function freeText(b: Book, i: Item, from: string, now: number): string {
  const today = dayOf(now), start = realDay(from) && from >= today ? from : today, out: string[] = []; if (start > plus(today, 90)) return 'Записываем не дальше чем на 90 дней вперёд.';
  for (let k = 0; k < 14 && out.length < 3; k++) { const d = plus(start, k), f = freeTimes(b, i, d, now); if (f.length) out.push(`${sayDay(d)} (${d}): ${f.join(', ')}`); else if (!k) out.push(`${sayDay(d)}: свободного времени нет`); } return `Свободно. ${out.join('. ')}.`;
}
const stockBack = (b: Book, d: Deal, sign: 1 | -1) => d.kind === 'goods' ? b.items.map(i => { const q = d.lines.filter(l => l.id === i.id).reduce((s, l) => s + l.qty, 0); return q && i.stock !== null ? { ...i, stock: Math.max(0, i.stock + sign * q) } : i; }) : b.items;
const push = (b: Book, d: Deal): Book => ({ ...b, n: Math.max(b.n, d.n), items: stockBack(b, d, -1), deals: [...b.deals, d].slice(-1500) });

/** Runs one wish. The text goes back to the model as a fact; `deal` is there only when something has really changed. */
export async function perform(a: Act, who: Who, now = Date.now()): Promise<{ text: string; deal?: Deal; what?: 'made' | 'cancel' | 'move' }> {
  const b = await getBook();
  if (a.do === 'free') { const l = pick(b, a); if (!l) return { text: 'Уточни, на какую услугу смотреть время.' }; const i = l[0].i; if (i.kind === 'time') return { text: freeText(b, { ...i, minutes: l.reduce((s, x) => s + x.i.minutes, 0) }, a.date, now) }; if (i.kind === 'goods') return { text: i.stock === null ? `«${i.name}»: наличие не ведём, нужно уточнить у человека.` : `«${i.name}»: осталось ${i.stock}.` }; if (!realDay(a.date)) return { text: 'Спроси, на какой день.' }; const n = left(b, i, a.date); return { text: !open(b, a.date) ? `${sayDay(a.date)} не работаем.` : n === null ? `«${i.name}»: на ${sayDay(a.date)} можно оформить бронь.` : `«${i.name}» на ${sayDay(a.date)}: свободно ${Math.max(0, n)}.` }; }
  if (a.do === 'sum') { const l = pick(b, a); if (!l) return { text: 'Уточни позиции для расчёта.' }; if (l.some(x => !x.i.price)) return { text: 'У позиции цена по запросу, посчитает человек.' }; return { text: `Расчёт: ${l.map(x => `${x.i.name} ${tenge(x.i.price)} × ${x.qty} = ${tenge(x.i.price * x.qty)}`).join('; ')}. Итого ${tenge(l.reduce((s, x) => s + x.i.price * x.qty, 0))}.` }; }
  let text = '', deal: Deal | undefined;
  if (a.do === 'book') { await change(b => { deal = undefined; const same = (d: Deal, x: Deal) => live(d) && d.dialog === x.dialog && d.day === x.day && d.at === x.at && now - d.made < 36e5 && JSON.stringify(d.lines) === JSON.stringify(x.lines); const r = build(b, a, who, now); if (typeof r === 'string') { const twin = b.deals.find(d => d.dialog === who.dialog && live(d) && now - d.made < 36e5 && d.day === (a.date || undefined) && (!a.time || !d.at || clock(d.at) === a.time) && d.lines.map(l => l.id).join() === a.items.map(i => i.id).join()); text = twin ? `Уже оформлено: ${describe(twin)}. Второй раз не создавай.` : r; return b; } const twin = b.deals.find(d => same(d, r)); if (twin) { text = `Уже оформлено: ${describe(twin)}. Второй раз не создавай.`; return b; } if (b.deals.filter(d => d.dialog === who.dialog && live(d) && now - d.made < 864e5).length >= 5) { text = 'Не создано: слишком много заказов за сутки, передай человеку.'; return b; } deal = r; return push(b, r); }); return deal ? { text: `Создано ${describe(deal)}. ${deal.status === 'ok' ? 'Подтверждено.' : 'Ждёт подтверждения человеком, так клиенту и скажи.'} Имя ${deal.name}, контакт ${deal.contact}.`, deal, what: 'made' } : { text }; }
  if (a.do === 'cancel' || a.do === 'move') {
    await change(b => { deal = undefined; const mine = b.deals.filter(d => d.dialog === who.dialog && (d.status === 'new' || d.status === 'ok') && !(d.at && d.at < now)), old = mine.find(d => d.n === a.deal) ?? (mine.length === 1 && !a.deal ? mine[0] : undefined); if (!old) { text = mine.length ? `Уточни номер: ${mine.map(describe).join('; ')}.` : 'У этого клиента нет активных заказов.'; return b; }
      if (a.do === 'cancel') { deal = { ...old, status: 'cancel' }; return { ...b, items: stockBack(b, old, 1), deals: b.deals.map(d => d.id === old.id ? deal! : d) }; }
      if (old.kind === 'goods') { text = 'Товарный заказ меняет человек: поставь human: true.'; return b; } const r = build(b, { ...a, items: old.lines.map(l => ({ id: l.id, qty: l.qty })), note: old.note }, { dialog: old.dialog, name: old.name, contact: old.contact }, now, old); if (typeof r === 'string') { text = r.replace('Не создано', 'Не перенесено'); return b; } deal = r; return { ...b, deals: b.deals.map(d => d.id === old.id ? r : d) }; });
    return deal ? { text: a.do === 'cancel' ? `Отменено ${describe(deal)}.` : `Перенесено. Теперь ${describe(deal)}.`, deal, what: a.do } : { text };
  }
  return { text: '' };
}
export const dealsOf = async (dialog: string) => (await getBook()).deals.filter(d => d.dialog === dialog && live(d) && d.status !== 'done').slice(-5);

/* ---------- the boss ---------- */
export const newDeal = z.object({ name: z.string().trim().min(1, 'Нужно имя').max(60), contact: z.string().trim().max(80).default(''), items: actSchema.shape.items.min(1, 'Выберите услугу или товар'), date: z.string().max(10).default(''), time: z.string().max(5).default(''), note: z.string().max(300).default('') });
export async function addDeal(p: z.input<typeof newDeal>): Promise<Deal> { const x = newDeal.parse(p); let d: Deal | undefined; await change(b => { const r = build(b, { do: 'book', deal: 0, ...x }, { dialog: '', name: x.name, contact: x.contact || 'без телефона' }, Date.now()); if (typeof r === 'string') throw new Rejected(r.replace('Не создано: ', '').replace(/^./, c => c.toUpperCase())); d = { ...r, status: 'ok' }; return push(b, d); }); return d!; }
const NEXT: Record<Status, Status[]> = { new: ['ok', 'cancel'], ok: ['ready', 'done', 'cancel'], ready: ['done', 'cancel'], done: [], cancel: [] };
export async function moveStatus(id: string, to: Status): Promise<Deal> { let d: Deal | undefined; await change(b => { const old = b.deals.find(x => x.id === id); if (!old) throw new Rejected('Заказ не найден'); if (!NEXT[old.status].includes(to)) throw new Rejected(`Заказ уже ${LABEL[old.status]}`); d = { ...old, status: to }; return { ...b, items: to === 'cancel' ? stockBack(b, old, 1) : b.items, deals: b.deals.map(x => x.id === id ? d! : x) }; }); return d!; }
/** Words for the customer. Written by code: the number, the time and the sum are always right. */
export const clientText = (d: Deal, what: Status | 'remind') => { const s = describe(d); return what === 'ok' ? `Подтверждаем ${d.kind === 'goods' ? 'заказ' : 'запись'} ${s}.` : what === 'ready' ? `Ваш заказ ${s} готов.` : what === 'cancel' ? `К сожалению, ${d.kind === 'goods' ? 'заказ' : 'запись'} ${s} пришлось отменить. Напишите здесь, подберём другой вариант.` : what === 'remind' ? `Напоминаем про ${d.kind === 'goods' ? 'заказ' : 'запись'} ${s}. Если планы изменились, напишите здесь: перенесём или отменим.` : ''; };
/** Marks reminders as taken in the same write, so two rounds cannot remind twice. */
export async function takeReminders(now = Date.now()): Promise<Deal[]> { const H = 36e5, due = (b: Book, d: Deal) => b.remind && d.status === 'ok' && !d.reminded && d.kind !== 'goods' && !!d.day && now - d.made > 3 * H && ((t) => t - now > 2 * H && t - now < 26 * H)(d.at ?? at(d.day, open(b, d.day)?.from ?? '10:00')); const b = await getBook(); if (!b.deals.some(d => due(b, d))) return []; let l: Deal[] = []; await change(b => { l = b.deals.filter(d => due(b, d)); return { ...b, deals: b.deals.map(d => l.includes(d) ? { ...d, reminded: true } : d) }; }); return l; }
