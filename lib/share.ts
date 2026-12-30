/** Public links. A finished video becomes visible to everyone only when its author asks for it, and stops being visible at once when they change their mind. */
import { randomBytes } from 'node:crypto';
import { Rejected } from './machine.ts';
import { mutate, mutateDoc, rawStore, store } from './store.ts';
import { as, OWNER, tenant, type Tenant } from './tenant.ts';
import type { Project } from './types.ts';
import { asTenant, findUser } from './users.ts';

export type Share = { uid: string; pid: string; at: number; views: number; reports: number; off?: boolean };
const ID = (t: string) => 'share-' + t, LIST = 'shares';
export const tokenOk = (t: string) => /^[0-9a-f]{16}$/.test(t);
const site = () => process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const shareUrl = (t: string, host = '') => `${site() || !host ? `https://${site()}` : host}/v/${t}`;

export async function shareVideo(id: string): Promise<string> {
  const p = (await store().getProject(id))?.project; if (!p) throw new Rejected('Видео не найдено');
  if (p.state !== 'READY' || !p.out.final) throw new Rejected('Поделиться можно готовым видео. Сначала утвердите финал');
  if (p.share) { if ((await getShare(p.share))?.off) throw new Rejected('Владелец сайта закрыл эту ссылку'); return p.share; }
  const token = randomBytes(8).toString('hex'), s: Share = { uid: tenant().uid, pid: id, at: Date.now(), views: 0, reports: 0 };
  await rawStore().casDoc(ID(token), s, 0); await mutateDoc<string[]>(LIST, [], l => [...l, token].slice(-1000), rawStore()); return (await mutate(id, x => x.share ? x : { ...x, share: token })).share!;
}
export const unshare = (id: string) => mutate(id, ({ share: _, ...p }) => p as Project);
export const getShare = async (t: string) => tokenOk(t) ? (await rawStore().getDoc<Share>(ID(t)))?.data ?? null : null;
/** Everything is checked again on every visit: the video, the author's wish, the author's account and the owner's decision. */
export async function openShare(t: string): Promise<{ share: Share; project: Project; who: Tenant } | null> {
  const share = await getShare(t); if (!share || share.off) return null;
  const project = (await rawStore().getProject(share.pid))?.project; if (!project || project.share !== t || project.state !== 'READY' || project.channelId !== share.uid) return null;
  if (share.uid === OWNER.uid) return { share, project, who: OWNER }; const u = await findUser(share.uid); return u && !u.blocked ? { share, project, who: asTenant(u) } : null;
}
export const fileOf = (o: { project: Project; who: Tenant }, kind: 'video' | 'cover') => { const k = kind === 'video' ? o.project.out.final : o.project.out.cover; return k ? as(o.who, () => store().url(k)) : null; };
/** A lost count is better than a page that waits. */
export const bump = (t: string, k: 'views' | 'reports') => mutateDoc<Share | null>(ID(t), null, s => s && { ...s, [k]: s[k] + 1 }, rawStore()).catch(() => {});
export const setOff = (t: string, off: boolean) => mutateDoc<Share | null>(ID(t), null, s => s && { ...s, off }, rawStore());
export async function allShares() { const l = (await rawStore().getDoc<string[]>(LIST))?.data ?? []; return (await Promise.all(l.slice(-200).reverse().map(async t => { const s = await getShare(t), p = s && (await rawStore().getProject(s.pid))?.project; return s && p?.share === t ? { token: t, title: p.script?.title ?? p.brief.topic, ...s } : null; }))).filter(x => !!x); }
