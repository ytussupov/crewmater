/** What Crew did without being asked. The boss can always see it. */
import { mutateDoc, store } from './store.ts';
export type Entry = { at: number; text: string };
export const listJournal = async () => (await store().getDoc<Entry[]>('journal'))?.data ?? [];
export const journal = (text: string) => mutateDoc<Entry[]>('journal', [], l => [...l, { at: Date.now(), text: text.slice(0, 400) }].slice(-200));
export const doneToday = async (now = Date.now()) => (await listJournal()).filter(x => x.at > now - 864e5).length;
/** A runaway loop must not write to everyone. */
export const underLimit = async () => await doneToday() < 60;
