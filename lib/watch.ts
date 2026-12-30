/** Notices what changed on a public page since the last look: a competitor's prices, a tender list, a law. */
import { readPage } from './providers/http.ts';
import { mutateDoc, store } from './store.ts';
type Seen = Record<string, { at: number; parts: string[] }>;
export async function checkPage(url: string) {
  const text = await readPage(url), parts = [...new Set(text.split(/(?<=[.!?;])\s+|\s{2,}|\s[|•·]\s/).map(s => s.trim()).filter(s => s.length > 3))].slice(0, 400), old = ((await store().getDoc<Seen>('watch'))?.data ?? {})[url];
  await mutateDoc<Seen>('watch', {}, w => Object.fromEntries(Object.entries({ ...w, [url]: { at: Date.now(), parts } }).sort((a, b) => b[1].at - a[1].at).slice(0, 20))); if (!old) return { first: true, note: 'Запомнил страницу. В следующий раз скажу, что изменилось', untrusted_page_text: text.slice(0, 1500) };
  const a = new Set(old.parts), b = new Set(parts), cut = (l: string[]) => l.join('\n').slice(0, 2500); return { first: false, lastLook: new Date(old.at).toISOString(), changed: parts.some(x => !a.has(x)) || old.parts.some(x => !b.has(x)), untrusted_added: cut(parts.filter(x => !a.has(x))), untrusted_removed: cut(old.parts.filter(x => !b.has(x))) };
}
