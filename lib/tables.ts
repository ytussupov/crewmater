/** Tables from a file. The model picks the question, this code does the arithmetic. */
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { Rejected } from './machine.ts';
import { mutateDoc, store } from './store.ts';
export type TableRow = { id: string; name: string; columns: string[]; rows: number; at: number };
type Saved = { columns: string[]; rows: string[][] }; const MAX_ROWS = 10_000, MAX_COLS = 40;
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, ''), head = s.split(/\r?\n/, 1)[0], sep = [';', '\t', ','].map(c => [c, head.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0], out: string[][] = []; let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; } else if (c === '"' && !cell) q = true; else if (c === sep) { row.push(cell.trim()); cell = ''; } else if (c === '\n') { row.push(cell.trim()); if (row.some(Boolean)) out.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c; }
  row.push(cell.trim()); if (row.some(Boolean)) out.push(row); return out;
}
export const number = (s: string) => { let t = s.replace(/[\s\u00a0\u202f₸$€₽%]|тг\.?|тенге|kzt/gi, ''); if (!/^-?[\d.,]+$/.test(t)) return null; if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replaceAll('.', '').replace(',', '.') : t.replaceAll(',', ''); else t = /^-?\d{1,3}(,\d{3}){2,}$/.test(t) ? t.replaceAll(',', '') : t.replace(',', '.'); const n = Number(t); return Number.isFinite(n) ? n : null; };
export const listTables = async () => (await store().getDoc<TableRow[]>('tables'))?.data ?? [];
export async function saveTable(name: string, text: string): Promise<TableRow> {
  const all = parseCsv(text); if (all.length < 2) throw new Rejected('В файле нужна строка с названиями колонок и хотя бы одна строка данных'); if (all.length - 1 > MAX_ROWS || all[0].length > MAX_COLS) throw new Rejected(`Пока до ${MAX_ROWS} строк и ${MAX_COLS} колонок`);
  const columns = all[0].map((c, i) => c.slice(0, 60) || `Колонка ${i + 1}`), rows = all.slice(1).map(r => columns.map((_, i) => (r[i] ?? '').slice(0, 300))), t: TableRow = { id: randomBytes(5).toString('hex'), name: name.replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 80) || 'Таблица', columns, rows: rows.length, at: Date.now() };
  await mutateDoc<TableRow[]>('tables', [], l => { if (l.length >= 20) throw new Rejected('Хранится до 20 таблиц. Удалите старые'); return [t, ...l]; }); await store().casDoc('table-' + t.id, { columns, rows } satisfies Saved, 0); return t;
}
export async function dropTable(id: string) { let hit = false; await mutateDoc<TableRow[]>('tables', [], l => { hit = l.some(t => t.id === id); return l.filter(t => t.id !== id); }); if (hit) await mutateDoc<Saved>('table-' + id, { columns: [], rows: [] }, () => ({ columns: [], rows: [] })); return hit; }
export const querySchema = z.object({ how: z.enum(['sum', 'avg', 'min', 'max', 'count']), measure: z.string().optional().describe('Числовая колонка, для count не нужна'), groupBy: z.string().optional().describe('Колонка для разбивки'), filter: z.object({ column: z.string(), equals: z.string().optional(), contains: z.string().optional(), from: z.number().optional(), to: z.number().optional() }).optional(), limit: z.number().int().min(1).max(50).default(20) });
export async function query(id: string, o: z.input<typeof querySchema>) {
  const t = /^[0-9a-f]{10}$/.test(id) && (await listTables()).some(x => x.id === id) ? (await store().getDoc<Saved>('table-' + id))?.data : null; if (!t) throw new Rejected('Таблица не найдена');
  const low = (s: string) => s.trim().toLowerCase(), col = (n?: string) => { if (!n) return -1; const i = t.columns.findIndex(c => low(c) === low(n)); if (i < 0) throw new Rejected(`Нет колонки «${n}». Есть: ${t.columns.join(', ')}`); return i; }, m = col(o.measure), g = col(o.groupBy), f = o.filter, fc = col(f?.column); if (o.how !== 'count' && m < 0) throw new Rejected('Укажите числовую колонку');
  const rows = t.rows.filter(r => { if (!f) return true; const v = r[fc], n = number(v); return (f.equals === undefined || low(v) === low(f.equals)) && (f.contains === undefined || low(v).includes(low(f.contains))) && (f.from === undefined || n !== null && n >= f.from) && (f.to === undefined || n !== null && n <= f.to); });
  let skipped = 0; const calc = (l: string[][]) => { if (o.how === 'count') return l.length; const n = l.map(r => number(r[m])).filter(x => x !== null); if (!n.length) return null; const s = n.reduce((a, b) => a + b, 0), v = o.how === 'sum' ? s : o.how === 'avg' ? s / n.length : n.reduce((a, b) => o.how === 'min' ? Math.min(a, b) : Math.max(a, b)); return Math.round(v * 100) / 100; };
  if (m >= 0) skipped = rows.filter(r => number(r[m]) === null).length; const by = new Map<string, string[][]>(); if (g >= 0) for (const r of rows) by.set(r[g], [...by.get(r[g]) ?? [], r]);
  return { total: calc(rows), matched: rows.length, skippedNotNumbers: skipped, rows: [...by].map(([k, l]) => [k || '(пусто)', calc(l)] as [string, number | null]).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).slice(0, o.limit ?? 20) };
}
