import { z } from 'zod';
import type { Risk } from './contracts.ts';

type Req = { method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'; path: string; query?: Record<string, string | number | undefined>; json?: unknown; form?: Record<string, string> };
export type Op = {
  about: string; risk: Risk; input: z.ZodType; build(a: any): Req; pick?(data: any): unknown;
  untrusted?: boolean;   // the answer holds text written by people outside
  sendsData?: boolean;   // a write that could carry company data out
  idempotent?: boolean;  // the service accepts an idempotency key, so a repeat is safe
};
export type Connector = { id: string; origin: string; headers?: Record<string, string>; auth(secret: string): Record<string, string>; ops: Record<string, Op> };
const bearer = (s: string) => ({ authorization: `Bearer ${s}` }), seg = encodeURIComponent, name = z.string().regex(/^[\w.-]{1,100}$/), id = z.string().regex(/^[\w-]{1,80}$/);

export const CONNECTORS: Connector[] = [
  { id: 'github', origin: 'https://api.github.com', headers: { accept: 'application/vnd.github+json', 'user-agent': 'shadowcut-employee' }, auth: bearer, ops: {
    list_issues: { about: 'Открытые задачи репозитория', risk: 'read', untrusted: true, input: z.object({ owner: name, repo: name, limit: z.number().int().min(1).max(50).default(20) }), build: a => ({ method: 'GET', path: `/repos/${seg(a.owner)}/${seg(a.repo)}/issues`, query: { state: 'open', per_page: a.limit } }), pick: d => d.map((i: any) => ({ number: i.number, title: i.title, body: String(i.body ?? '').slice(0, 1500), url: i.html_url })) },
    create_issue: { about: 'Создать задачу', risk: 'reversible', sendsData: true, input: z.object({ owner: name, repo: name, title: z.string().min(3).max(200), body: z.string().max(10_000) }), build: a => ({ method: 'POST', path: `/repos/${seg(a.owner)}/${seg(a.repo)}/issues`, json: { title: a.title, body: a.body } }), pick: d => ({ number: d.number, url: d.html_url }) },
    open_pull_request: { about: 'Открыть PR из готовой ветки', risk: 'reversible', sendsData: true, input: z.object({ owner: name, repo: name, title: z.string().min(3).max(200), head: z.string().max(200), base: z.string().max(200), body: z.string().max(20_000) }), build: a => ({ method: 'POST', path: `/repos/${seg(a.owner)}/${seg(a.repo)}/pulls`, json: { title: a.title, head: a.head, base: a.base, body: a.body } }), pick: d => ({ number: d.number, url: d.html_url }) },
    merge_pull_request: { about: 'Слить PR в основную ветку', risk: 'irreversible', input: z.object({ owner: name, repo: name, number: z.number().int().positive() }), build: a => ({ method: 'PUT', path: `/repos/${seg(a.owner)}/${seg(a.repo)}/pulls/${a.number}/merge`, json: {} }) },
  } },
  { id: 'stripe', origin: 'https://api.stripe.com', auth: bearer, ops: {
    list_charges: { about: 'Последние платежи', risk: 'read', input: z.object({ limit: z.number().int().min(1).max(100).default(20), created_after: z.number().int().optional() }), build: a => ({ method: 'GET', path: '/v1/charges', query: { limit: a.limit, 'created[gte]': a.created_after } }), pick: d => d.data.map((c: any) => ({ id: c.id, amount: c.amount, currency: c.currency, status: c.status, refunded: c.refunded, created: c.created })) },
    refund: { about: 'Вернуть деньги. amount в минимальных единицах валюты', risk: 'financial', idempotent: true, input: z.object({ charge: id, amount: z.number().int().positive(), reason: z.enum(['duplicate', 'fraudulent', 'requested_by_customer']) }), build: a => ({ method: 'POST', path: '/v1/refunds', form: { charge: a.charge, amount: String(a.amount), reason: a.reason } }), pick: d => ({ id: d.id, status: d.status, amount: d.amount }) },
  } },
  { id: 'notion', origin: 'https://api.notion.com', headers: { 'notion-version': '2022-06-28' }, auth: bearer, ops: {
    search: { about: 'Поиск страниц', risk: 'read', untrusted: true, input: z.object({ query: z.string().max(200) }), build: a => ({ method: 'POST', path: '/v1/search', json: { query: a.query, page_size: 10 } }), pick: d => d.results.map((r: any) => ({ id: r.id, url: r.url, type: r.object })) },
    create_page: { about: 'Создать страницу внутри другой', risk: 'reversible', input: z.object({ parent_page_id: id, title: z.string().max(200), text: z.string().max(1900) }), build: a => ({ method: 'POST', path: '/v1/pages', json: { parent: { page_id: a.parent_page_id }, properties: { title: { title: [{ text: { content: a.title } }] } }, children: [{ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ type: 'text', text: { content: a.text } }] } }] } }), pick: d => ({ id: d.id, url: d.url }) },
  } },
  { id: 'linear', origin: 'https://api.linear.app', auth: bearer, ops: {
    my_team_issues: { about: 'Задачи команды', risk: 'read', untrusted: true, input: z.object({ team_key: name }), build: a => ({ method: 'POST', path: '/graphql', json: { query: 'query($k:String!){issues(first:30,filter:{team:{key:{eq:$k}}}){nodes{id identifier title state{name} dueDate}}}', variables: { k: a.team_key } } }), pick: d => d.data.issues.nodes },
    create_issue: { about: 'Создать задачу', risk: 'reversible', input: z.object({ team_id: id, title: z.string().max(200), description: z.string().max(10_000) }), build: a => ({ method: 'POST', path: '/graphql', json: { query: 'mutation($i:IssueCreateInput!){issueCreate(input:$i){success issue{identifier url}}}', variables: { i: { teamId: a.team_id, title: a.title, description: a.description } } } }), pick: d => d.data.issueCreate.issue },
  } },
  { id: 'hubspot', origin: 'https://api.hubapi.com', auth: bearer, ops: {
    get_contact: { about: 'Карточка контакта', risk: 'read', untrusted: true, input: z.object({ contact_id: id }), build: a => ({ method: 'GET', path: `/crm/v3/objects/contacts/${seg(a.contact_id)}` }), pick: d => d.properties },
    update_contact: { about: 'Изменить поля контакта', risk: 'reversible', input: z.object({ contact_id: id, properties: z.record(z.string(), z.string().max(2000)) }), build: a => ({ method: 'PATCH', path: `/crm/v3/objects/contacts/${seg(a.contact_id)}`, json: { properties: a.properties } }), pick: d => ({ id: d.id }) },
    delete_contact: { about: 'Удалить контакт', risk: 'irreversible', input: z.object({ contact_id: id }), build: a => ({ method: 'DELETE', path: `/crm/v3/objects/contacts/${seg(a.contact_id)}` }) },
  } },
];
/** An integration the agent wrote itself. An admin registers the host once; anything but GET needs approval, because nobody declared what it does. */
export const customConnector = (o: { id: string; origin: string; header?: string }): Connector => {
  const u = new URL(o.origin); if (u.protocol !== 'https:' || u.origin !== o.origin || !u.hostname.includes('.') || /^[\d.]+$/.test(u.hostname) || u.hostname.endsWith('.internal') || u.hostname.endsWith('.local')) throw new Error('Нужен публичный https-адрес без пути');
  const path = z.string().regex(/^\/[^\s?#\\]{0,400}$/).refine(p => !p.split('/').includes('..'), 'Путь без ..');
  return { id: `custom_${o.id}`, origin: o.origin, auth: s => o.header ? { [o.header]: s } : bearer(s), ops: {
    get: { about: `Прочитать из ${u.hostname}`, risk: 'read', untrusted: true, input: z.object({ path, query: z.record(z.string(), z.string()).default({}) }), build: a => ({ method: 'GET', path: a.path, query: a.query }) },
    send: { about: `Изменить данные в ${u.hostname}`, risk: 'irreversible', sendsData: true, input: z.object({ method: z.enum(['POST', 'PUT', 'PATCH', 'DELETE']), path, json: z.unknown() }), build: a => ({ method: a.method, path: a.path, json: a.json }) },
  } };
};
