import { createHash } from 'node:crypto';
/** Same meaning, same string: key order must not change a hash that guards an approval. */
export const canonical = (v: unknown): string => v === undefined ? 'null' : v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? `[${v.map(canonical).join(',')}]` : `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => a < b ? -1 : 1).map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(',')}}`;
export const sha = (...v: unknown[]) => createHash('sha256').update(v.map(canonical).join('\0')).digest('hex');
