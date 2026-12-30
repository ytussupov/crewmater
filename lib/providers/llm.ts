import { z } from 'zod';
import { hash } from '../cost.ts';
import { ask } from './messages.ts';

/** One structured call. The answer is forced through a tool schema and checked again with zod. */
export async function askJson<T extends z.ZodType>(o: { projectId: string; label: string; system: string; user: string; schema: T; fix?: (raw: unknown) => unknown; cap?: number; check?: (v: z.infer<T>) => string | null; smart?: boolean }): Promise<z.infer<T>> {
  const { $schema: _, ...input_schema } = z.toJSONSchema(o.schema) as Record<string, unknown>;
  const messages: { role: 'user' | 'assistant'; content: string }[] = [{ role: 'user', content: o.user }];
  let why = '';
  for (let i = 0; i < 3; i++) {
    const key = `llm/${hash(o.projectId, o.label, Date.now(), i)}`, cap = o.cap ?? 4000;
    const r = await ask({ smart: o.smart, spendId: o.projectId, key, label: o.label, chars: o.system.length + o.user.length, body: { max_tokens: cap, system: o.system, messages, tools: [{ name: 'result', description: o.smart ? 'Always finish by calling this tool with the result' : 'Return the finished result', input_schema }], tool_choice: o.smart ? { type: 'auto' } : { type: 'tool', name: 'result' } } });
    const out = o.schema.safeParse((o.fix ?? (x => x))(r.content.find(c => c.type === 'tool_use')?.input));
    why = out.success ? o.check?.(out.data) ?? '' : out.error.issues.slice(0, 4).map(x => x.path.join('.') + ': ' + x.message).join('; ');
    if (out.success && !why) return out.data;
    messages[0].content = `${o.user}\n\nПрошлый ответ не подошёл: ${why}. Исправь это.`;
  }
  throw new Error('ИИ трижды вернул неподходящий ответ: ' + why);
}
