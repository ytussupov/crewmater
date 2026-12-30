/** The morning report. Every number is counted by code, so it costs nothing and cannot be wrong by imagination. */
import { cfg } from './config.ts';
import { listDialogs, listLeads } from './desk.ts';
import { listGaps } from './lessons.ts';
import { mutateDoc, store } from './store.ts';
type Seen = { day: string; off?: boolean };
const local = (t: number) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: cfg.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(t).map(x => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, hour: +p.hour }; };
export const setBrief = (on: boolean) => mutateDoc<Seen>('brief', { day: '' }, s => ({ ...s, off: !on }));
export const briefOn = async () => !(await store().getDoc<Seen>('brief'))?.data.off;
export async function facts(now = Date.now()) {
  const [d, l, g] = [await listDialogs(), await listLeads(), await listGaps()], day = now - 864e5, open = l.filter(x => !x.done);
  return { talks: d.filter(x => x.at > day).length, waiting: d.filter(x => x.need), fresh: l.filter(x => x.at > day).length, open, late: open.filter(x => x.at < day), gaps: [...g].sort((a, b) => b.n - a.n) };
}
export async function briefText(now = Date.now()): Promise<string> {
  const f = await facts(now); if (!f.talks && !f.waiting.length && !f.open.length) return ''; const out = ['Доброе утро! Вот что по клиентам.', `За сутки: диалогов ${f.talks}, новых заявок ${f.fresh}.`];
  if (f.waiting.length) out.push(`Ждут вашего ответа: ${f.waiting.length}. Начните с самого давнего.`);
  if (f.late.length) out.push(`Не обработаны больше суток:\n${f.late.slice(0, 5).map(x => `- ${x.name || 'Без имени'}, ${x.contact}${x.need ? `. ${x.need}` : ''}`).join('\n')}`);
  if (f.gaps.length) out.push(`Чему меня научить (спрашивали клиенты):\n${f.gaps.slice(0, 3).map(x => `- ${x.q}${x.n > 1 ? ` (раз: ${x.n})` : ''}`).join('\n')}\nОтветы можно вписать на сайте: «Клиенты», «Обучение».`);
  return out.join('\n\n');
}
/** Once a day, in the morning, and only when there is something to say. */
export async function dueBrief(now = Date.now()): Promise<string> {
  const { day, hour } = local(now); if (hour < 9 || hour > 13) return ''; let mine = false; await mutateDoc<Seen>('brief', { day: '' }, s => { mine = !s.off && s.day !== day; return mine ? { ...s, day } : s; }); return mine ? briefText(now) : '';
}
