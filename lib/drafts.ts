/** Replies that Crew prepared for a customer. Only a person's press sends one. */
import { randomBytes } from 'node:crypto';
import { fromHuman, nameOf, readDialog } from './desk.ts';
import { Rejected } from './machine.ts';
import { mutateDoc, store } from './store.ts';
export type Draft = { id: string; dialog: string; to: string; text: string; at: number; sent?: boolean };
export const listDrafts = async () => (await store().getDoc<Draft[]>('drafts'))?.data ?? [];
export async function addDraft(dialog: string, text: string): Promise<Draft> { await readDialog(dialog); const d: Draft = { id: randomBytes(5).toString('hex'), dialog, to: await nameOf(dialog), text: text.trim().slice(0, 2000), at: Date.now() }; await mutateDoc<Draft[]>('drafts', [], l => [...l, d].slice(-60)); return d; }
export async function sendDraft(id: string, text?: string): Promise<Draft> {
  let d: Draft | undefined, again = false; await mutateDoc<Draft[]>('drafts', [], l => l.map(x => { if (x.id !== id) return x; again = !!x.sent; return d = { ...x, text: text?.trim().slice(0, 2000) || x.text, sent: true }; })); if (!d) throw new Rejected('Черновик не найден'); if (again) throw new Rejected('Этот ответ уже отправлен');
  try { await fromHuman(d.dialog, d.text, { keep: true }); } catch (e) { await mutateDoc<Draft[]>('drafts', [], l => l.map(x => x.id === id ? { ...x, sent: false } : x)); throw e; } return d;
}
