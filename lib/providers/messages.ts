import { ALT_MODELS, cfg, PRICE, SMART_MODEL } from '../config.ts';
import { book, OverBudget } from '../cost.ts';
import { store } from '../store.ts';
import { ApiError, call } from './http.ts';

export type Block = { type: string; text?: string; id?: string; name?: string; input?: unknown };
export type Reply = { content: Block[]; stop_reason: string; usage: { input_tokens: number; output_tokens: number; server_tool_use?: { web_search_requests?: number } } };

/**
 * One model call in the Messages format, booked before it is sent.
 * With an Anthropic key it goes to Anthropic. Without one it goes to Vercel AI Gateway, which has the same format,
 * needs no key on Vercel and gives a free monthly credit. If the first model is busy or gone, the next one is tried.
 */
export async function ask(o: { spendId: string; key: string; label: string; chars: number; body: { max_tokens: number } & Record<string, unknown>; searches?: number; smart?: boolean }): Promise<Reply> {
  const direct = !!cfg.anthropicKey, token = direct ? '' : cfg.gatewayToken;
  if (!direct && !token) throw new Error('ИИ не подключён');
  const smart = !direct && !!o.smart, models = direct ? [{ id: cfg.llmModel, in: PRICE.llmIn, out: PRICE.llmOut }] : smart ? [SMART_MODEL, ...ALT_MODELS] : ALT_MODELS, search = (o.searches ?? 0) * PRICE.search;
  for (let i = 0; ; i++) {
    const m = models[i], key = i ? `${o.key}-${i}` : o.key;
    const deep = smart && i === 0, body = deep ? { ...o.body, max_tokens: o.body.max_tokens + 4000, thinking: { type: 'enabled', budget_tokens: 3000 } } : o.body; // room to think on top of the answer
    try { await book(o.spendId, key, o.label, o.chars / 2 * m.in + body.max_tokens * m.out + search); } catch (e) { if (deep && e instanceof OverBudget) continue; throw e; } // no money for deep thought: a simpler answer is better than none
    try {
      const r = await (await call(direct ? 'https://api.anthropic.com/v1/messages' : 'https://ai-gateway.vercel.sh/v1/messages', {
        name: direct ? 'Claude API' : 'Vercel AI Gateway', method: 'POST', timeout: 90_000, retries: direct ? 2 : 1,
        headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', ...(direct ? { 'x-api-key': cfg.anthropicKey } : { authorization: `Bearer ${token}` }) },
        body: JSON.stringify({ model: m.id, ...body }),
      })).json() as Reply;
      await store().setSpend(key, { status: 'done', usd: r.usage.input_tokens * m.in + r.usage.output_tokens * m.out + (r.usage.server_tool_use?.web_search_requests ?? 0) * PRICE.search });
      return deep ? { ...r, content: r.content.filter(c => c.type !== 'thinking' && c.type !== 'redacted_thinking') } : r; // private notes are not shown and not sent back
    } catch (e) {
      if (!(e instanceof ApiError)) throw e; // no answer: it may have been billed, so the booking stays
      await store().setSpend(key, { status: 'done', usd: 0 }); // refused calls are not billed
      if (!direct && e.status === 402) throw new Error('Бесплатные кредиты Vercel на ИИ закончились или ещё не включены. Проверьте раздел AI Gateway в Vercel');
      if (i + 1 >= models.length || e.status === 401) throw e;
    }
  }
}
