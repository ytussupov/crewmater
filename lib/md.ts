/** A small, safe subset of Markdown for documents: headings, paragraphs, lists, tables, bold. Everything else stays plain text. */
export type Block = { kind: 'h'; level: number; text: string } | { kind: 'p'; text: string } | { kind: 'ul' | 'ol'; items: string[] } | { kind: 'table'; rows: string[][] };
const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
export function parse(md: string): Block[] {
  const out: Block[] = [], L = md.replace(/\r/g, '').split('\n'); let i = 0;
  while (i < L.length) {
    const l = L[i], h = /^(#{1,4})\s+(.+)/.exec(l); if (!l.trim() || /^\s*([-*_])\1{2,}\s*$/.test(l)) { i++; continue; } if (h) { out.push({ kind: 'h', level: h[1].length, text: h[2].trim() }); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l)) { const rows: string[][] = []; for (; i < L.length && /^\s*\|.*\|\s*$/.test(L[i]); i++) if (!/^[\s|:-]+$/.test(L[i])) rows.push(cells(L[i])); if (rows.length) out.push({ kind: 'table', rows }); continue; }
    const li = /^\s*(?:([-*•])|(\d+)[.)])\s+(.+)/.exec(l); if (li) { const kind = li[1] ? 'ul' : 'ol', items: string[] = []; for (let m; i < L.length && (m = /^\s*(?:([-*•])|(\d+)[.)])\s+(.+)/.exec(L[i])) && !!m[1] === (kind === 'ul'); i++) items.push(m[3].trim()); out.push({ kind, items }); continue; }
    const p: string[] = []; for (; i < L.length && L[i].trim() && !/^(#{1,4}\s|\s*\|.*\|\s*$|\s*[-*•]\s|\s*\d+[.)]\s)/.test(L[i]); i++) p.push(L[i].trim()); if (p.length) out.push({ kind: 'p', text: p.join('\n') }); else i++;
  }
  return out;
}
/** Splits **bold** from the rest. */
export const spans = (s: string) => s.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map(x => x.startsWith('**') && x.endsWith('**') && x.length > 4 ? { bold: true, text: x.slice(2, -2) } : { bold: false, text: x });
