import { NextResponse } from 'next/server';
import { chatId, getBot } from '@/lib/bot';
import { channels, runnable } from '@/lib/agent';
import { chatRunnable, getThread, wakeDue, work } from '@/lib/chat';
import { getCompany, knowledge } from '@/lib/company';
import { cfg } from '@/lib/config';
import { connected } from '@/lib/channels';
import { awake, duty, lastRound } from '@/lib/duty';
import { getBook } from '@/lib/deals';
import { listRules } from '@/lib/rules';
import { listJournal } from '@/lib/journal';
import { isAuto, getDesk, listDialogs, listLeads, used } from '@/lib/desk';
import { listDrafts } from '@/lib/drafts';
import { listGaps } from '@/lib/lessons';
import { listPapers } from '@/lib/papers';
import { getPay, myOrder } from '@/lib/plans';
import { listTables } from '@/lib/tables';
import { findUser } from '@/lib/users';
import { quote } from '@/lib/cost';
import { api, kick, later } from '@/lib/server';
import { listSkills } from '@/lib/skills';
import { getShare, shareUrl } from '@/lib/share';
import { store } from '@/lib/store';
import { refreshTrends, savedTrends } from '@/lib/trends';
import { tenant } from '@/lib/tenant';
import { listTasks } from '@/lib/tasks';

const site = (o: string) => process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : o;
/** Data of the screen that is open, and nothing for the others. */
async function office(id: string, origin: string) {
  if (id === 'desk') { const [desk, dialogs, leads, n, co, channels] = await Promise.all([getDesk(), listDialogs(), listLeads(), used(), getCompany(), connected()]), gaps = await listGaps(); return { gaps: [...gaps].sort((a, b) => +!!b.answer - +!!a.answer || b.n - a.n), desk: { ...desk, channels, url: desk.token ? `${site(origin)}/c/${desk.token}` : '' }, dialogs: dialogs.slice(0, 100), leads: leads.slice(-200).reverse(), used: n, auto: await isAuto(), journal: (await listJournal()).slice(-60).reverse(), awake: await awake(), round: await lastRound(), limit: tenant().owner ? null : cfg.plan.replies, ready: !!co.name && !!knowledge(co, false) }; }
  if (id === 'docs') return { papers: await listPapers(), tables: await listTables() };
  if (id === 'orders') { const b = await getBook(), end = b.deals.filter(d => d.status === 'done' || d.status === 'cancel').slice(-60); return { book: { ...b, deals: [...b.deals.filter(d => d.status !== 'done' && d.status !== 'cancel'), ...end] }, rules: await listRules(), on: (await getDesk()).on, stats: { done: b.deals.filter(d => d.status === 'done' && d.made > Date.now() - 30 * 864e5).length, sum: b.deals.filter(d => d.status === 'done' && d.made > Date.now() - 30 * 864e5).reduce((a, d) => a + d.total, 0) } }; }
  if (id === 'company') return { company: await getCompany() };
  if (id === 'plan') { const u = await findUser(tenant().uid); return { order: await myOrder(), pay: await getPay(), until: u?.plan?.until ?? null, used: await used() }; }
  return null;
}
export type Office = Awaited<ReturnType<typeof office>>;

/** Screens that are not a video. */
const SCREENS = ['chat', 'videos', 'tasks', 'skills', 'links', 'memory', 'usage', 'new', 'account', 'people', 'growth', 'desk', 'docs', 'company', 'plan', 'orders'];
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/** One endpoint for the whole screen. It also wakes up a job whose function was cut off. */
export const GET = api(async req => {
  const t = tenant(), id = new URL(req.url).searchParams.get('id') ?? '', st = store();
  const [chs, list, month, thread, tasks] = await Promise.all([channels(), st.listProjects(), st.monthSpend(), getThread(), listTasks()]);
  const due = tasks.some(t => !t.paused && t.nextAt <= Date.now());
  if (due || chatRunnable(thread)) later(async () => { if (due) await wakeDue(); await work(); });
  if (id === 'desk' || id === 'chat') later(async () => { if (Date.now() - await lastRound() > 5 * 6e4 && (await getDesk()).on) await duty(); });
  const msgs = thread.msgs.slice(-60), last = new Set(msgs.flatMap(m => m.projects ?? []).slice(-6));
  // Live cards for the videos mentioned most recently in the chat.
  const cards = id === 'chat' ? await Promise.all(list.filter(p => last.has(p.id)).map(async p => {
    if (runnable(p)) kick(p.id);
    const key = p.out.final ?? p.out.draft, ask = p.state === 'DRAFT_PREVIEW' && p.status === 'waiting' ? await quote(p, chs.find(c => c.id === p.channelId)!) : null;
    return { id: p.id, title: p.script?.title ?? p.brief.topic, state: p.state, status: p.status, step: p.step, error: p.error, key, video: key ? await st.url(key) : undefined, quote: ask };
  })) : [];
  const p = id && !SCREENS.includes(id) && /^[\w-]{1,40}$/.test(id) ? (await st.getProject(id))?.project : undefined;
  let project = null;
  if (p) {
    if (runnable(p)) kick(p.id);
    const ch = chs.find(c => c.id === p.channelId)!, u = (k?: string, n?: string) => k ? st.url(k, n) : undefined;
    const name = (p.script?.title ?? 'video').replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'video';
    const [draft, final, cover, srt, dlFinal, dlCover, thumbs, spent, q] = await Promise.all([
      u(p.out.draft), u(p.out.final), u(p.out.cover), u(p.out.srt, name + '.srt'), u(p.out.final, name + '.mp4'), u(p.out.cover, name + '.jpg'),
      Promise.all(p.scenes.map(s => s.visual ? st.url(s.visual.key) : null)), st.projectSpend(p.id),
      p.state === 'DRAFT_PREVIEW' && p.status === 'waiting' ? quote(p, ch) : null,
    ]);
    const sh = p.share ? await getShare(p.share) : null;
    project = { ...p, job: null, link: p.share && sh && !sh.off ? { url: shareUrl(p.share, new URL(req.url).origin), views: sh.views } : null, urls: { draft, final, cover, srt, dlFinal, dlCover, thumbs }, spent, quote: q };
  }
  const thumbs = id === 'videos' ? await Promise.all(list.slice(0, 30).map(async x => { const k = x.out.cover ?? x.scenes.find(s => s.visual?.kind === 'image')?.visual?.key; return k ? { key: k, url: await st.url(k) } : null; })) : [];
  const names = new Map(list.map(x => [x.id, x.script?.title ?? x.brief.topic]));
  const usage = id === 'usage' ? (await st.spendRows()).map(s => ({ at: s.at, label: s.label, usd: s.usd, where: !t.owner || !/^u[0-9a-f]{10}-/.test(s.projectId) ? s.projectId.includes('chat-') ? 'Чат' : names.get(s.projectId) || 'Удалённое видео' : 'Другие пользователи' })) : null;
  const topics = id === 'chat' || id === 'new' || id === 'videos' ? await savedTrends(chs[0].lang) : null; if (topics?.stale) later(() => refreshTrends(chs[0].lang));
  const bot = ['links', 'account', 'chat'].includes(id) ? await getBot() : null, linked = !!bot && !!await chatId();
  return NextResponse.json({
    office: await office(id, new URL(req.url).origin), plan: t.owner ? 'owner' : t.plan ?? 'free',
    trends: topics?.list ?? [],
    telegram: { bot: !!bot, linked },
    me: { owner: t.owner, email: t.email, limits: t.owner ? null : cfg.guestVideos }, usage, skills: id === 'skills' ? await listSkills() : null, timezone: cfg.timezone,
    channels: chs, project, tasks, cards,
    chat: { name: cfg.agentName, sent: msgs.some(m => m.drafts) ? (await listDrafts()).filter(d => d.sent).map(d => d.id) : [], msgs, busy: thread.pending, step: thread.step },
    projects: list.map((x, i) => ({ id: x.id, at: x.createdAt, seconds: x.out.seconds, thumb: thumbs[i] ?? null, title: x.script?.title ?? x.brief.topic ?? x.brief.url, state: x.state, status: x.status, lang: x.brief.lang, auto: !!x.auto })),
    budget: { month, monthly: cfg.mine, perVideo: cfg.perVideo },
    keys: { llm: cfg.hasAi, fal: !!cfg.falKey, eleven: !!cfg.elevenKey, pexels: !!cfg.pexelsKey, cron: await awake() },
  }, { headers: { 'cache-control': 'no-store' } });
});
