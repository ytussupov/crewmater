/** What Crew knows about the company. Open facts may be told to customers, closed ones only to the boss. */
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { Rejected } from './machine.ts';
import { mutateDoc, store } from './store.ts';

export type Fact = { id: string; title: string; text: string; open: boolean };
export type Company = { name: string; about: string; contacts: string; hours: string; facts: Fact[] };
const NONE: Company = { name: '', about: '', contacts: '', hours: '', facts: [] }, MAX = 60, SIZE = 40_000;
export const companySchema = z.object({ name: z.string().trim().max(80), about: z.string().trim().max(600), contacts: z.string().trim().max(300), hours: z.string().trim().max(200) }).partial();
export const factSchema = z.object({ title: z.string().trim().min(1, 'Назовите запись').max(80), text: z.string().trim().min(1, 'Добавьте текст').max(4000), open: z.boolean() });
export const getCompany = async () => (await store().getDoc<Company>('company'))?.data ?? NONE;
const change = (f: (c: Company) => Company) => mutateDoc<Company>('company', NONE, c => { const n = f(c); if (n.facts.length > MAX || n.facts.reduce((a, x) => a + x.text.length, 0) > SIZE) throw new Rejected('Слишком много записей. Удалите старые или сократите текст'); return n; });
export const saveCompany = (p: z.infer<typeof companySchema>) => change(c => ({ ...c, ...p }));
export async function addFact(f: z.infer<typeof factSchema>) { const x: Fact = { id: randomBytes(4).toString('hex'), ...f }; await change(c => ({ ...c, facts: [...c.facts, x] })); return x; }
export const editFact = (id: string, p: Partial<Omit<Fact, 'id'>>) => change(c => ({ ...c, facts: c.facts.map(f => f.id === id ? { ...f, ...p } : f) }));
export const dropFact = (id: string) => change(c => ({ ...c, facts: c.facts.filter(f => f.id !== id) }));
export const knowledge = (c: Company, all: boolean) => [c.name && `Компания: ${c.name}`, c.about && `Чем занимается: ${c.about}`, c.contacts && `Контакты: ${c.contacts}`, c.hours && `Часы работы: ${c.hours}`, ...c.facts.filter(f => all || f.open).map(f => `${f.title}${all && !f.open ? ' (внутреннее, клиентам не говорить)' : ''}: ${f.text}`)].filter(Boolean).join('\n');
