/** What people read right now. Source: open Wikipedia page view statistics (CC0) and article introductions. No key, no AI, no cost. */
import { createHash } from 'node:crypto';
import { AGENT, call } from './providers/http.ts';
import { mutateDoc, rawStore } from './store.ts';
import type { Lang } from './types.ts';

export type Trend = { id: string; title: string; about: string; url: string; views: number; rise: number | null };
type Saved = { at: number; tryAt: number; list: Trend[] };
const FRESH = 6 * 36e5, RETRY = 10 * 6e4, KEEP = 3 * 864e5, EMPTY: Saved = { at: 0, tryAt: 0, list: [] };
const get = async (url: string) => (await call(url, { name: 'Википедия', timeout: 8000, retries: 1, headers: { 'user-agent': AGENT, accept: 'application/json' } })).json();

/** Living people, crime, adult and show-business pages lead the charts, but an invented cartoon about them could hurt someone or copy someone's work. */
const TITLE = /^(заглавная|служебная|википедия|портал|файл|категория|список|main_page|special|wikipedia|portal|file|list_of|басты_бет|арнайы|уикипедия|\d|.*(фильм|сериал|film|series|album|deaths))/i;
const ABOUT = /(род\.|born|туған|\d{4}\s*[—–-]\s*(\d|н\.\s*в)|актр?[ёеи]с?|певи?ц|рэпер|блогер|политик|президент|депутат|футбол|хокке|клуб|спортсмен|фильм|сериал|аниме|альбом|сингл|песня|компьютерная игра|видеоигр|actor|actress|singer|rapper|politician|president|football|film|television|album|song|video game|әнші|актер|саясаткер|секс|порно|полов|эроти|sexual|porn|erotic|убий|убит|террор|теракт|войн|вооруж|взрыв|казн|пытк|самоуб|наркот|murder|kill|terror|war\b|weapon|suicide|drug|нацис|холокост|геноцид|nazi|genocide|соғыс)/i;

export async function fetchTrends(lang: Lang, now = Date.now()): Promise<Trend[]> {
  const day = (n: number) => new Date(now - n * 864e5).toISOString().slice(0, 10).replaceAll('-', '/'), top = async (n: number): Promise<{ article: string; views: number }[]> => (await get(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${lang}.wikipedia/all-access/${day(n)}`)).items[0].articles;
  let first = 1; const today = await top(1).catch(() => { first = 2; return top(2); }), before = new Map((await top(first + 1).catch(() => [])).map(a => [a.article, a.views]));
  const rise = (a: { article: string; views: number }) => { const b = before.get(a.article); return b ? a.views / b : null; };
  const list = today.slice(0, 600).filter(a => !TITLE.test(a.article) && a.article.length < 60).map(a => ({ ...a, rise: rise(a) })).sort((a, b) => Math.min(b.rise ?? 3, 6) * Math.log10(b.views) - Math.min(a.rise ?? 3, 6) * Math.log10(a.views)).slice(0, 100), out: Trend[] = [];
  for (let i = 0; i < list.length && out.length < 12; i += 20) {
    const part = list.slice(i, i + 20), r = await get(`https://${lang}.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', prop: 'extracts|pageprops', ppprop: 'disambiguation', exintro: '1', explaintext: '1', exlimit: '20', titles: part.map(a => a.article).join('|') })}`);
    const pages = new Map<string, { title: string; extract?: string; pageprops?: object }>((r.query?.pages ?? []).map((p: { title: string }) => [p.title, p]));
    for (const a of part) {
      const title = a.article.replaceAll('_', ' '), p = pages.get(title), text = p?.extract?.replace(/\s+/g, ' ').trim() ?? '';
      if (text.length < 120 || p?.pageprops || ABOUT.test(text.slice(0, 700)) || ABOUT.test(title)) continue;
      const cut = /^.{60,190}?[.!?](?=\s[\p{Lu}«]|$)/u.exec(text)?.[0] ?? text.slice(0, 170).replace(/\s\S*$/, '') + '…';
      out.push({ id: createHash('sha256').update(lang + title).digest('hex').slice(0, 10), title, about: cut, url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(a.article)}`, views: a.views, rise: a.rise && Math.round((a.rise - 1) * 100) });
    }
  }
  return out.slice(0, 12);
}
export async function savedTrends(lang: Lang): Promise<{ list: Trend[]; stale: boolean }> { const d = (await rawStore().getDoc<Saved>('trends-' + lang))?.data ?? EMPTY; return { list: Date.now() - d.at < KEEP ? d.list : [], stale: Date.now() - d.at > FRESH && Date.now() - d.tryAt > RETRY }; }
/** One refresh at a time; when Wikipedia does not answer, yesterday's topics stay. */
export async function refreshTrends(lang: Lang): Promise<Trend[]> {
  let mine = false; const old = await mutateDoc<Saved>('trends-' + lang, EMPTY, d => { mine = Date.now() - d.at > FRESH && Date.now() - d.tryAt > RETRY; return mine ? { ...d, tryAt: Date.now() } : d; }, rawStore()); if (!mine) return old.list;
  try { const list = await fetchTrends(lang); if (list.length < 3) return old.list; await mutateDoc<Saved>('trends-' + lang, EMPTY, () => ({ at: Date.now(), tryAt: Date.now(), list }), rawStore()); return list; } catch (e) { console.error('trends', lang, (e as Error).message); return old.list; }
}
export const trendTopic = (t: Pick<Trend, 'title'>) => `«${t.title}»: самое неожиданное, что стоит об этом знать. Факты только из источника.`;
