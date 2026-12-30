/** What Crew could not answer. A person answers once, approves, and the next customer gets the answer at once. */
import { randomBytes } from 'node:crypto';
import { addFact } from './company.ts';
import { Rejected } from './machine.ts';
import { mutateDoc, store } from './store.ts';
export type Gap = { id: string; dialog: string; q: string; at: number; n: number; answer?: string; dialogs?: string[] };
/** Customers who were told "I will find out". The background round goes back to them. */
export type Promise1 = { dialog: string; q: string };
export async function takePromises() { let mine: Promise1[] = []; if (!(await store().getDoc<Promise1[]>('promises'))?.data.length) return mine; await mutateDoc<Promise1[]>('promises', [], l => { mine = l; return []; }); return mine; }
const change = (f: (l: Gap[]) => Gap[]) => mutateDoc<Gap[]>('gaps', [], f);
/** A question becomes part of what every customer may see, so contacts and sums written by a stranger are cut out of it. */
export const clean = (s: string) => s.replace(/[<>]/g, '').replace(/[\w.+-]+@[\w-]+\.[\w.]+|https?:\/\/\S+|@\w{4,}/g, '…').replace(/\+?\d[\d\s()\-.,]*\d|\d/g, '…').replace(/\s+/g, ' ').trim().slice(0, 80);
const words = (s: string) => new Set(s.toLowerCase().replace(/ё/g, 'е').match(/[\p{L}]{4,}/gu)?.map(w => w.slice(0, 5)) ?? []);
const alike = (a: string, b: string) => { const x = words(a), y = words(b); if (!x.size || !y.size) return a === b; let k = 0; for (const w of x) if (y.has(w)) k++; return k / Math.min(x.size, y.size) >= .75 && k >= Math.min(2, x.size, y.size); };
export const listGaps = async () => (await store().getDoc<Gap[]>('gaps'))?.data ?? [];
export async function addGap(dialog: string, text: string): Promise<void> {
  const q = clean(text); if (q.replace(/…/g, '').trim().length < 6) return;
  await change(l => { const old = l.find(g => alike(g.q, q)); return old ? l.map(g => g === old ? { ...g, n: g.n + 1, dialog, dialogs: [...new Set([...g.dialogs ?? [g.dialog], dialog])].slice(-20), at: Date.now() } : g) : [...l, { id: randomBytes(5).toString('hex'), dialog, dialogs: [dialog], q, at: Date.now(), n: 1 }].slice(-60); });
}
/** The latest open question of this talk gets the words the person has just written. */
export async function heard(dialog: string, answer: string): Promise<Gap | undefined> { let hit: Gap | undefined; await change(l => { const g = l.findLast(x => x.dialog === dialog && !x.answer); hit = g && { ...g, answer: answer.slice(0, 1000), dialogs: (g.dialogs ?? []).filter(x => x !== dialog) }; return g ? l.map(x => x === g ? hit! : x) : l; }); return hit; }
export async function learn(id: string, p: { title?: string; text?: string } = {}): Promise<string> {
  const g = (await listGaps()).find(x => x.id === id); if (!g) throw new Rejected('Этот вопрос уже разобран'); const text = (p.text ?? g.answer ?? '').trim(); if (!text) throw new Rejected('Напишите ответ'); const title = (p.title?.trim() || g.q).slice(0, 80);
  await addFact({ title, text, open: true }); await forget(id);
  await mutateDoc<Promise1[]>('promises', [], l => [...l, ...(g.dialogs ?? []).map(dialog => ({ dialog, q: title }))].slice(-100)); return title;
}
export const forget = (id: string) => change(l => l.filter(g => g.id !== id));
