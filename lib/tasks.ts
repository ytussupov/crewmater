import { randomUUID } from 'node:crypto';
import { cfg } from './config.ts';
import { Rejected } from './machine.ts';
import { mutateDoc, store } from './store.ts';
import { isOwner } from './tenant.ts';

export type Task = { id: string; title: string; instruction: string; days: number[]; time: string; nextAt: number; lastAt?: number; paused?: boolean; once?: boolean };
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const parts = (t: number, tz: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t).map(x => [x.type, x.value]));
  return { wd: DAY.indexOf(p.weekday), utc: Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) };
};
/** Next local HH:MM on one of the weekdays (0 = Sunday), strictly after `from`. */
export function nextRun(days: number[], time: string, from = Date.now(), tz = cfg.timezone): number {
  const [h, m] = time.split(':').map(Number);
  for (let d = 0; d <= 8; d++) {
    const n = parts(from + d * 864e5, tz), local = n.utc - n.utc % 864e5 + (h * 60 + m) * 6e4;
    let at = local - (n.utc - Math.floor((from + d * 864e5) / 6e4) * 6e4);
    at += local - parts(at, tz).utc; // corrects a daylight-saving change in between
    if (at > from && days.includes(n.wd)) return at;
  }
  throw new Error('Не удалось найти время запуска');
}

export const listTasks = async () => (await store().getDoc<Task[]>('tasks'))?.data ?? [];
/** A single run on a date like 2026-12-30, by the company's clock. */
export function onceAt(date: string, time: string, now = Date.now()): { days: number[]; at: number } { const d = Date.parse(date + 'T00:00:00Z'); if (!Number.isFinite(d)) throw new Rejected('Неверная дата'); const days = [new Date(d).getUTCDay()], at = nextRun(days, time, d - 864e5); if (at <= now) throw new Rejected('Это время уже прошло'); if (at > now + 366 * 864e5) throw new Rejected('Не дальше чем на год вперёд'); return { days, at }; }
export async function addTask(t: Pick<Task, 'title' | 'instruction' | 'days' | 'time'> & { date?: string }): Promise<Task> {
  const { date, ...rest } = t, one = date ? onceAt(date, t.time) : null, task: Task = { ...rest, id: 't' + randomUUID().slice(0, 6), days: one?.days ?? [...new Set(t.days)], nextAt: one?.at ?? nextRun(t.days, t.time), ...(one ? { once: true } : {}) };
  await mutateDoc<Task[]>('tasks', [], l => { const max = isOwner() ? 20 : cfg.guestVideos.tasks; if (l.length >= max) throw new Rejected(`Регулярных задач может быть не больше ${max}`); return [...l, task]; });
  return task;
}
export async function removeTask(id: string) { let hit = false; await mutateDoc<Task[]>('tasks', [], l => { hit = l.some(t => t.id === id); return l.filter(t => t.id !== id); }); return hit; }
export async function editTask(id: string, p: Partial<Pick<Task, 'title' | 'instruction' | 'days' | 'time' | 'paused'>>): Promise<Task | undefined> {
  let out: Task | undefined;
  await mutateDoc<Task[]>('tasks', [], l => l.map(t => {
    if (t.id !== id) return t;
    const n = { ...t, ...p };
    // A new time or a resumed task starts from the next date, so a missed one is not run late.
    return out = p.days || p.time || p.paused === false ? { ...n, nextAt: nextRun(n.days, n.time) } : n;
  }));
  return out;
}
/** Takes due tasks and moves them to the next date in the same write, so two crons cannot run one task twice. */
export async function takeDue(now = Date.now()): Promise<Task[]> {
  const isDue = (t: Task) => !t.paused && t.nextAt <= now;
  if (!(await listTasks()).some(isDue)) return [];
  let due: Task[] = [];
  await mutateDoc<Task[]>('tasks', [], l => { due = l.filter(isDue); return l.filter(t => !(t.once && isDue(t))).map(t => isDue(t) ? { ...t, lastAt: now, nextAt: nextRun(t.days, t.time, now) } : t); });
  return due;
}
