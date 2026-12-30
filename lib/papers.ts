/** Documents Crew writes: offers, letters, instructions, reports. Kept as text, given out as Word. */
import { randomBytes } from 'node:crypto';
import { BorderStyle, Document, HeadingLevel, LevelFormat, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import { cfg } from './config.ts';
import { Rejected } from './machine.ts';
import { parse, spans } from './md.ts';
import { mutateDoc, store } from './store.ts';
import { isOwner } from './tenant.ts';

export type PaperRow = { id: string; title: string; at: number };
export type Paper = PaperRow & { text: string };
const ok = (id: string) => /^[0-9a-f]{12}$/.test(id);
export const listPapers = async () => (await store().getDoc<PaperRow[]>('papers'))?.data ?? [];
export const getPaper = async (id: string) => { const p = ok(id) ? (await store().getDoc<Paper | { gone: true }>('paper-' + id))?.data : null; return p && !('gone' in p) ? p : null; };
export async function savePaper(p: { id?: string; title: string; text: string }): Promise<Paper> {
  if (p.id && !await getPaper(p.id)) throw new Rejected('Документ не найден'); const x: Paper = { id: p.id ?? randomBytes(6).toString('hex'), title: p.title.trim().slice(0, 120) || 'Без названия', text: p.text.slice(0, 40_000), at: Date.now() };
  await mutateDoc<PaperRow[]>('papers', [], l => { if (!p.id && !isOwner() && l.length >= cfg.plan.papers) throw new Rejected(`На вашем тарифе хранится до ${cfg.plan.papers} документов. Удалите старые или смените тариф`); return [{ id: x.id, title: x.title, at: x.at }, ...l.filter(r => r.id !== x.id)]; });
  await mutateDoc<Paper>('paper-' + x.id, x, () => x); return x;
}
export async function dropPaper(id: string) { let hit = false; await mutateDoc<PaperRow[]>('papers', [], l => { hit = l.some(r => r.id === id); return l.filter(r => r.id !== id); }); if (hit) await mutateDoc<object>('paper-' + id, {}, () => ({ gone: true })); return hit; }
export async function docx(id: string): Promise<{ name: string; data: Buffer }> {
  const p = await getPaper(id); if (!p) throw new Rejected('Документ не найден'); const runs = (s: string) => spans(s).flatMap(x => x.text.split('\n').map((t, i) => new TextRun({ text: t, bold: x.bold, break: i ? 1 : 0 }))), line = { style: BorderStyle.SINGLE, size: 4, color: 'BBBBBB' }, H = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4]; let n = 0; const lists: string[] = [];
  const children = parse(p.text).flatMap(b => b.kind === 'h' ? [new Paragraph({ heading: H[b.level - 1], spacing: { before: 240, after: 120 }, children: runs(b.text) })] : b.kind === 'p' ? [new Paragraph({ spacing: { after: 160 }, children: runs(b.text) })] : b.kind !== 'table' ? b.kind === 'ul' ? b.items.map(t => new Paragraph({ bullet: { level: 0 }, children: runs(t) })) : (lists.push('n' + ++n), b.items.map(t => new Paragraph({ numbering: { reference: 'n' + n, level: 0 }, children: runs(t) })))
    : [new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: b.rows.map((r, i) => new TableRow({ tableHeader: !i, children: Array.from({ length: Math.max(...b.rows.map(x => x.length)) }, (_, k) => new TableCell({ margins: { top: 60, bottom: 60, left: 100, right: 100 }, borders: { top: line, bottom: line, left: line, right: line }, children: [new Paragraph({ children: i ? runs(r[k] ?? '') : [new TextRun({ text: (r[k] ?? '').replaceAll('**', ''), bold: true })] })] })) })) }), new Paragraph('')]);
  const doc = new Document({ creator: 'Crewmater', title: p.title, styles: { default: { document: { run: { font: 'Arial', size: 22 } } } }, numbering: { config: lists.map(reference => ({ reference, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] })) }, sections: [{ children }] });
  return { name: p.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'document', data: await Packer.toBuffer(doc) };
}
