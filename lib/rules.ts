/** The company's own processes: "when this happens, do that". Conditions are checked by code, not by a model. */
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { Rejected } from './machine.ts';
import { mutateDoc, store } from './store.ts';
export const EVENTS = { lead: 'Клиент оставил телефон', new: 'Новый заказ или запись', ok: 'Заказ подтверждён', ready: 'Заказ готов', done: 'Заказ завершён', cancel: 'Заказ отменён', need: 'Клиент ждёт человека' } as const;
export type Event = keyof typeof EVENTS;
export const WHO = { me: 'Напомнить мне', client: 'Написать клиенту', crew: 'Поручить Crew' } as const;
export const ruleSchema = z.object({ on: z.enum(Object.keys(EVENTS) as [Event, ...Event[]]), hours: z.number().min(0).max(24 * 60), who: z.enum(['me', 'client', 'crew']), text: z.string().trim().min(3, 'Напишите, что сделать').max(600), active: z.boolean().default(true) });
export type Rule = z.infer<typeof ruleSchema> & { id: string };
export type Ctx = { dialog: string; deal?: string; name: string; what: string };
export type Due = Ctx & { rule: string; at: number };
export const listRules = async () => (await store().getDoc<Rule[]>('rules'))?.data ?? [];
export async function addRule(p: z.input<typeof ruleSchema>) { const r: Rule = { ...ruleSchema.parse(p), id: 'r' + randomBytes(3).toString('hex') }; await mutateDoc<Rule[]>('rules', [], l => { if (l.length >= 20) throw new Rejected('Не больше 20 процессов'); return [...l, r]; }); return r; }
export const editRule = (id: string, p: Partial<Omit<Rule, 'id'>>) => mutateDoc<Rule[]>('rules', [], l => l.map(r => r.id === id ? { ...r, ...p } : r));
export const dropRule = (id: string) => mutateDoc<Rule[]>('rules', [], l => l.filter(r => r.id !== id));
export async function fire(on: Event, c: Ctx, now = Date.now()) { const l = (await listRules()).filter(r => r.active && r.on === on); if (l.length) await mutateDoc<Due[]>('rule-queue', [], q => [...q, ...l.map(r => ({ ...c, rule: r.id, at: now + r.hours * 36e5 }))].slice(-500)); }
export async function takeRules(now = Date.now()): Promise<(Due & { r: Rule })[]> { if (!(await store().getDoc<Due[]>('rule-queue'))?.data.some(x => x.at <= now)) return []; let l: Due[] = []; await mutateDoc<Due[]>('rule-queue', [], q => { l = q.filter(x => x.at <= now).slice(0, 20); return q.filter(x => !l.includes(x)); }); const rules = await listRules(); return l.flatMap(x => { const r = rules.find(r => r.id === x.rule && r.active); return r ? [{ ...x, r }] : []; }); }
export const fill = (t: string, c: Ctx) => t.replaceAll('{имя}', c.name || 'здравствуйте').replaceAll('{заказ}', c.what);
