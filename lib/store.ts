import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cfg } from './config.ts';
import { tenant, type Tenant } from './tenant.ts';
import type { Channel, Project } from './types.ts';

export type Spend = { key: string; projectId: string; label: string; usd: number; at: number; status: 'reserved' | 'submitted' | 'done' | 'refunded'; ref?: string };
type Row = { project: Project; version: number };

export interface Store {
  getChannel(id: string): Promise<Channel | null>;
  listChannels(): Promise<Channel[]>;
  putChannel(c: Channel): Promise<void>;
  getProject(id: string): Promise<Row | null>;
  listProjects(limit?: number, channelId?: string): Promise<Project[]>;
  removeProject(id: string): Promise<void>;
  addProject(p: Project): Promise<void>;
  /** compare-and-swap: false when someone else saved first */
  casProject(p: Project, version: number): Promise<boolean>;
  getDoc<T>(id: string): Promise<{ data: T; version: number } | null>;
  /** version 0 = create */
  casDoc(id: string, data: unknown, version: number): Promise<boolean>;
  /** atomically checks the monthly limit and books the amount; false = over budget */
  reserve(s: Omit<Spend, 'status' | 'at'>, monthly: number): Promise<boolean>;
  getSpend(key: string): Promise<Spend | null>;
  setSpend(key: string, patch: Partial<Pick<Spend, 'status' | 'ref' | 'usd'>>): Promise<void>;
  monthSpend(): Promise<number>;
  projectSpend(id: string): Promise<number>;
  /** this month's payments, newest first */
  spendRows(prefix?: string): Promise<Spend[]>;
  /** removes everything one person has: videos, files, chat, settings. The cost ledger stays, it holds no content. */
  dropTenant(uid: string): Promise<void>;
  putFile(key: string, data: Buffer, type: string): Promise<void>;
  getFile(key: string): Promise<Buffer>;
  hasFile(key: string): Promise<boolean>;
  removeFiles(keys: string[]): Promise<void>;
  url(key: string, download?: string): Promise<string>;
}

const monthStart = () => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); };
export const safeKey = (k: string) => /^[a-z0-9]+(\/[A-Za-z0-9_-]+)+\.[a-z0-9]+$/.test(k);

/* ---------- local files: development and tests ---------- */
class LocalStore implements Store {
  private q: Promise<unknown> = Promise.resolve();
  constructor(private dir: string) {}
  private lock<T>(f: () => Promise<T>): Promise<T> { const r = this.q.then(f, f); this.q = r.catch(() => {}); return r; }
  private async read<T>(name: string, d: T): Promise<T> { try { return JSON.parse(await readFile(path.join(this.dir, name), 'utf8')); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return d; throw e; } }
  private async write(name: string, v: unknown) { const f = path.join(this.dir, name); await mkdir(path.dirname(f), { recursive: true }); await writeFile(f + '.tmp', JSON.stringify(v)); await rename(f + '.tmp', f); }
  async listChannels() { return Object.values(await this.read<Record<string, Channel>>('channels.json', {})); }
  async getChannel(id: string) { return (await this.read<Record<string, Channel>>('channels.json', {}))[id] ?? null; }
  putChannel(c: Channel) { return this.lock(async () => { const a = await this.read<Record<string, Channel>>('channels.json', {}); a[c.id] = c; await this.write('channels.json', a); }); }
  getProject(id: string) { return this.read<Row | null>(`projects/${id}.json`, null); }
  async listProjects(limit = 50, channelId?: string) {
    const names = await readdir(path.join(this.dir, 'projects')).catch(() => [] as string[]);
    const rows = await Promise.all(names.filter(n => n.endsWith('.json')).map(n => this.read<Row | null>('projects/' + n, null)));
    return rows.flatMap(r => r && (!channelId || r.project.channelId === channelId) ? [r.project] : []).sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
  }
  async removeProject(id: string) { await rm(path.join(this.dir, 'projects', id + '.json'), { force: true }); }
  addProject(p: Project) { return this.lock(() => this.write(`projects/${p.id}.json`, { project: p, version: 1 })); }
  casProject(p: Project, version: number) { return this.lock(async () => { const r = await this.getProject(p.id); if (r?.version !== version) return false; await this.write(`projects/${p.id}.json`, { project: p, version: version + 1 }); return true; }); }
  getDoc<T>(id: string) { return this.read<{ data: T; version: number } | null>(`docs/${id}.json`, null); }
  casDoc(id: string, data: unknown, version: number) { return this.lock(async () => { if (((await this.getDoc(id))?.version ?? 0) !== version) return false; await this.write(`docs/${id}.json`, { data, version: version + 1 }); return true; }); }
  private ledger() { return this.read<Record<string, Spend>>('ledger.json', {}); }
  private sum(l: Record<string, Spend>, ok: (s: Spend) => boolean) { return Object.values(l).filter(s => s.status !== 'refunded' && ok(s)).reduce((a, s) => a + s.usd, 0); }
  reserve(s: Omit<Spend, 'status' | 'at'>, monthly: number) { return this.lock(async () => { const l = await this.ledger(); if (this.sum(l, x => x.at >= monthStart() && x.key !== s.key) + s.usd > monthly + 1e-9) return false; l[s.key] = { ...s, at: Date.now(), status: 'reserved' }; await this.write('ledger.json', l); return true; }); }
  async getSpend(key: string) { return (await this.ledger())[key] ?? null; }
  setSpend(key: string, patch: Partial<Spend>) { return this.lock(async () => { const l = await this.ledger(); if (l[key]) { l[key] = { ...l[key], ...patch }; await this.write('ledger.json', l); } }); }
  async monthSpend() { return this.sum(await this.ledger(), s => s.at >= monthStart()); }
  async projectSpend(id: string) { return this.sum(await this.ledger(), s => s.projectId === id); }
  async spendRows(prefix = '') { return Object.values(await this.ledger()).filter(s => s.projectId.startsWith(prefix) && s.at >= monthStart() && s.status !== 'refunded').sort((a, b) => b.at - a.at); }
  private file(key: string) { if (!safeKey(key)) throw new Error('bad key'); return path.join(this.dir, 'files', key); }
  async putFile(key: string, data: Buffer) { const f = this.file(key); await mkdir(path.dirname(f), { recursive: true }); await writeFile(f, data); }
  getFile(key: string) { return readFile(this.file(key)); }
  async hasFile(key: string) { return readFile(this.file(key)).then(() => true, () => false); }
  async removeFiles(keys: string[]) { await Promise.all(keys.map(k => rm(this.file(k), { force: true }))); }
  async dropTenant(uid: string) {
    for (const p of await this.listProjects(1e6, uid)) await this.removeProject(p.id);
    await this.lock(async () => { const a = await this.read<Record<string, Channel>>('channels.json', {}); delete a[uid]; await this.write('channels.json', a); });
    for (const n of await readdir(path.join(this.dir, 'docs')).catch(() => [] as string[])) if (n.startsWith(uid + '-')) await rm(path.join(this.dir, 'docs', n), { force: true });
    await rm(path.join(this.dir, 'files', 'u', uid), { recursive: true, force: true });
  }
  async url(key: string, download?: string) { return `/api/files/${key}${download ? `?name=${encodeURIComponent(download)}` : ''}`; }
}

/* ---------- Supabase: production ---------- */
class SupabaseStore implements Store {
  private db: SupabaseClient;
  constructor(url: string, key: string) { this.db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }); }
  private ok<R extends { data: unknown; error: { message: string } | null }>(r: R): Extract<R, { error: null }>['data'] { if (r.error) throw new Error('Supabase: ' + r.error.message); return r.data as Extract<R, { error: null }>['data']; }
  private get files() { return this.db.storage.from('media'); }
  async listChannels() { return this.ok(await this.db.from('channels').select('data').order('created_at')).map(r => r.data as Channel); }
  async getChannel(id: string) { return (this.ok(await this.db.from('channels').select('data').eq('id', id).maybeSingle())?.data as Channel) ?? null; }
  async putChannel(c: Channel) { this.ok(await this.db.from('channels').upsert({ id: c.id, data: c })); }
  async getProject(id: string) { const r = this.ok(await this.db.from('projects').select('data,version').eq('id', id).maybeSingle()); return r ? { project: r.data as Project, version: r.version as number } : null; }
  async listProjects(limit = 50, channelId?: string) { const q = this.db.from('projects').select('data'); return this.ok(await (channelId ? q.eq('channel_id', channelId) : q).order('created_at', { ascending: false }).limit(limit)).map(r => r.data as Project); }
  async removeProject(id: string) { this.ok(await this.db.from('projects').delete().eq('id', id)); }
  async addProject(p: Project) { this.ok(await this.db.from('projects').insert({ id: p.id, channel_id: p.channelId, version: 1, data: p })); }
  async casProject(p: Project, version: number) { return this.ok(await this.db.from('projects').update({ data: p, version: version + 1, updated_at: new Date().toISOString() }).eq('id', p.id).eq('version', version).select('id')).length === 1; }
  async getDoc<T>(id: string) { const r = this.ok(await this.db.from('docs').select('data,version').eq('id', id).maybeSingle()); return r ? { data: r.data as T, version: r.version as number } : null; }
  async casDoc(id: string, data: unknown, version: number) {
    if (version) return this.ok(await this.db.from('docs').update({ data, version: version + 1 }).eq('id', id).eq('version', version).select('id')).length === 1;
    const r = await this.db.from('docs').insert({ id, data, version: 1 }); if (r.error?.code === '23505') return false; this.ok(r); return true;
  }
  async reserve(s: Omit<Spend, 'status' | 'at'>, monthly: number) { return this.ok(await this.db.rpc('reserve_spend', { p_key: s.key, p_project: s.projectId, p_label: s.label, p_usd: s.usd, p_ref: s.ref ?? null, p_monthly: monthly })) as boolean; }
  async getSpend(key: string) { const r = this.ok(await this.db.from('spend').select('*').eq('key', key).maybeSingle()); return r ? { key: r.key, projectId: r.project_id, label: r.label, usd: Number(r.usd), at: Date.parse(r.created_at), status: r.status, ref: r.ref ?? undefined } as Spend : null; }
  async setSpend(key: string, patch: Partial<Spend>) { this.ok(await this.db.from('spend').update(patch).eq('key', key)); }
  async monthSpend() { return Number(this.ok(await this.db.rpc('month_spend'))); }
  async projectSpend(id: string) { return this.ok(await this.db.from('spend').select('usd').eq('project_id', id).neq('status', 'refunded')).reduce((a, r) => a + Number(r.usd), 0); }
  async spendRows(prefix = '') { return this.ok(await this.db.from('spend').select('*').like('project_id', prefix + '%').gte('created_at', new Date(monthStart()).toISOString()).neq('status', 'refunded').order('created_at', { ascending: false }).limit(1000)).map(r => ({ key: r.key, projectId: r.project_id, label: r.label, usd: Number(r.usd), at: Date.parse(r.created_at), status: r.status }) as Spend); }
  async putFile(key: string, data: Buffer, type: string) { if (!safeKey(key)) throw new Error('bad key'); this.ok(await this.files.upload(key, data, { contentType: type, upsert: true })); }
  async getFile(key: string) { const d = this.ok(await this.files.download(key)); return Buffer.from(await d!.arrayBuffer()); }
  async hasFile(key: string) { const r = await this.files.exists(key); return !!r.data; }
  async removeFiles(keys: string[]) { for (let i = 0; i < keys.length; i += 100) this.ok(await this.files.remove(keys.slice(i, i + 100))); }
  async dropTenant(uid: string) {
    for (const kind of this.ok(await this.files.list(`u/${uid}`, { limit: 100 })) ?? []) for (;;) {
      const l = this.ok(await this.files.list(`u/${uid}/${kind.name}`, { limit: 100 })) ?? []; if (!l.length) break;
      await this.removeFiles(l.map(f => `u/${uid}/${kind.name}/${f.name}`));
    }
    this.ok(await this.db.from('projects').delete().eq('channel_id', uid)); this.ok(await this.db.from('channels').delete().eq('id', uid)); this.ok(await this.db.from('docs').delete().like('id', uid + '-%'));
  }
  async url(key: string, download?: string) { return this.ok(await this.files.createSignedUrl(key, 6 * 3600, download ? { download } : undefined))!.signedUrl; }
}

const g = globalThis as { __scStore?: Store };
/** Everything, for everyone. Only for accounts, sign-in and the cron. */
export const rawStore = (): Store => g.__scStore ??= cfg.supabaseUrl && cfg.supabaseKey ? new SupabaseStore(cfg.supabaseUrl, cfg.supabaseKey) : new LocalStore(process.env.DATA_DIR || path.join(process.cwd(), '.data'));

/** The store as one person sees it. Someone else's video, settings or file does not exist here. */
class Scoped implements Store {
  constructor(private s: Store, private t: Tenant) {}
  private mine = (p: Project) => p.channelId === this.t.uid;
  private f = (k: string) => this.t.owner ? k : `u/${this.t.uid}/${k}`;
  private d = (id: string) => this.t.owner ? id : `${this.t.uid}-${id}`;
  async getChannel(id: string) { return id === this.t.uid ? this.s.getChannel(id) : null; }
  async listChannels() { const c = await this.s.getChannel(this.t.uid); return c ? [c] : []; }
  async putChannel(c: Channel) { if (c.id !== this.t.uid) throw new Error('Чужой канал'); return this.s.putChannel(c); }
  async getProject(id: string) { const r = await this.s.getProject(id); return r && this.mine(r.project) ? r : null; }
  listProjects(limit = 50) { return this.s.listProjects(limit, this.t.uid); }
  async addProject(p: Project) { if (!this.mine(p)) throw new Error('Чужой проект'); return this.s.addProject(p); }
  async casProject(p: Project, v: number) { return this.mine(p) && this.s.casProject(p, v); }
  async removeProject(id: string) { if (await this.getProject(id)) await this.s.removeProject(id); }
  getDoc<T>(id: string) { return this.s.getDoc<T>(this.d(id)); }
  casDoc(id: string, data: unknown, v: number) { return this.s.casDoc(this.d(id), data, v); }
  reserve(s: Omit<Spend, 'status' | 'at'>, monthly: number) { return this.s.reserve(s, monthly); }
  getSpend(key: string) { return this.s.getSpend(key); }
  setSpend(key: string, p: Partial<Pick<Spend, 'status' | 'ref' | 'usd'>>) { return this.s.setSpend(key, p); }
  /** the owner pays for everyone, so the owner sees the whole sum */
  async monthSpend() { return this.t.owner ? this.s.monthSpend() : (await this.spendRows()).reduce((a, r) => a + r.usd, 0); }
  projectSpend(id: string) { return this.s.projectSpend(id); }
  spendRows() { return this.s.spendRows(this.t.owner ? undefined : this.t.uid + '-'); }
  async dropTenant() { throw new Error('Только для владельца'); }
  putFile(k: string, d: Buffer, type: string) { return this.s.putFile(this.f(k), d, type); }
  getFile(k: string) { return this.s.getFile(this.f(k)); }
  hasFile(k: string) { return this.s.hasFile(this.f(k)); }
  removeFiles(k: string[]) { return this.s.removeFiles(k.map(this.f)); }
  url(k: string, name?: string) { return this.s.url(this.f(k), name); }
}
export const store = (): Store => new Scoped(rawStore(), tenant());

/** Read-modify-write with retries. `f` must be free of side effects. */
export async function mutate(id: string, f: (p: Project) => Project): Promise<Project> {
  for (let i = 0; i < 12; i++) {
    const row = await store().getProject(id);
    if (!row) throw new Error('Проект не найден');
    const p = { ...f(row.project), updatedAt: Date.now() };
    if (await store().casProject(p, row.version)) return p;
    await new Promise(r => setTimeout(r, 20 + Math.random() * 60 * i));
  }
  throw new Error('Проект занят, попробуйте ещё раз');
}

export async function mutateDoc<T>(id: string, init: T, f: (d: T) => T, st: Store = store()): Promise<T> {
  for (let i = 0; i < 12; i++) {
    const row = await st.getDoc<T>(id), d = f(row?.data ?? structuredClone(init));
    if (await st.casDoc(id, d, row?.version ?? 0)) return d;
    await new Promise(r => setTimeout(r, 20 + Math.random() * 60 * i));
  }
  throw new Error('Данные заняты, попробуйте ещё раз');
}

/** True for the first caller in each stretch of time, false for the rest. */
export async function firstIn(name: string, ms: number) { let mine = false; await mutateDoc<{ at: number }>('gate-' + name, { at: 0 }, d => { mine = Date.now() - d.at >= ms; return mine ? { at: Date.now() } : d; }, rawStore()); return mine; }
