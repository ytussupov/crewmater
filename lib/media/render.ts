import { copyFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { hash } from '../cost.ts';
import { store } from '../store.ts';
import type { Channel, Project, Scene, Stage } from '../types.ts';
import { coverAss, sceneAss } from './captions.ts';
import { ffmpeg, ffmpegFrames, withDir } from './ffmpeg.ts';
import { beats, cover as coverArt, frame, minSeconds, newCanvas, STAGE_VERSION, type Shot } from './stage.ts';

export type Tier = 'draft' | 'final';
const T = {
  draft: { w: 540, h: 960, fps: 25, x264: ['-preset', 'ultrafast', '-crf', '28'], up: 1 },
  final: { w: 1080, h: 1920, fps: 30, x264: ['-preset', 'veryfast', '-crf', '20'], up: 1.5 },
};
const VERSION = 2; // bump to drop cached clips after changing the look
const root = () => process.cwd();
const fonts = async (dir: string) => { await mkdir(path.join(dir, 'f')); await copyFile(path.join(root(), 'assets/fonts/Montserrat-ExtraBold.ttf'), path.join(dir, 'f/m.ttf')); };

/** Pause after each line, and whole frames only, so that picture and sound never drift apart. */
export const sceneSeconds = (voice: number, tier: Tier, stage?: Stage) => { const f = T[tier].fps; return Math.max(Math.ceil(minSeconds(stage) * f), Math.ceil((voice + .28) * f)) / f; };
export const scenePlan = (s: Scene, tier: Tier, i: number, last: boolean, handle: string) => {
  const media = tier === 'final' && s.type === 'ai_video_hook' && s.hook ? { key: s.hook.key, kind: 'video' as const } : s.visual!;
  const voice = s.voice[tier]!, seconds = sceneSeconds(voice.seconds, tier);
  return { media, voice, seconds, key: `clip/${tier}-${hash(VERSION, media.key, voice.key, seconds, s.type === 'text_card' ? s.card || s.text : '', s.type === 'text_card', i % 4, i === 0, last, handle)}.mp4` };
};

/** Everything an animated scene needs, or null for scenes made from pictures. */
export function shotOf(p: Project, i: number, tier: Tier, handle: string): Shot | null {
  const s = p.scenes[i]; if (s.type !== 'story' || !s.stage || !p.cast?.length) return null; const v = s.voice[tier]!, b = p.scenes[i - 1];
  return { stage: s.stage, cast: p.cast, words: v.words, seconds: sceneSeconds(v.seconds, tier, s.stage), index: i, count: p.scenes.length, before: b?.type === 'story' ? b.stage?.bg : undefined, handle };
}
async function renderStage(o: Shot, tier: Tier, voiceKey: string): Promise<string> {
  const used = o.cast.filter(a => a.id === o.stage.actor || a.id === o.stage.actor2), key = `clip/${tier}-${hash('stage', STAGE_VERSION, { ...o, words: 0, cast: used }, voiceKey)}.mp4`, st = store(), t = T[tier];
  if (await st.hasFile(key)) return key;
  const n = Math.round(o.seconds * t.fps), { canvas, c } = newCanvas(t.w);
  await withDir(async d => {
    await ffmpegFrames(['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${t.w}x${t.h}`, '-r', String(t.fps), '-i', '-', '-an', '-vf', 'setsar=1,format=yuv420p', '-c:v', 'libx264', ...t.x264, '-profile:v', 'high', '-g', String(t.fps * 2), '-video_track_timescale', '90000', 'o.mp4'], d.path, n, i => { frame(c, o, i / t.fps); return canvas.data(); });
    await st.putFile(key, await d.read('o.mp4'), 'video/mp4');
  });
  return key;
}
/** Pops, ticks and whooshes under the moments when things appear. */
async function effects(p: Project, tier: Tier, secs: number[]): Promise<Buffer | null> {
  const R = 48000, load = async (n: string) => { const b = await readFile(path.join(root(), 'assets/sfx', n + '.wav')); return new Int16Array(new Uint8Array(b.subarray(44)).buffer); };
  const bank = { pop: await load('pop'), tick: await load('tick'), whoosh: await load('whoosh') }, mix = new Float32Array(Math.ceil(secs.reduce((a, b) => a + b, 0) * R)); let at = 0, any = false;
  p.scenes.forEach((_, i) => { const o = shotOf(p, i, tier, ''); if (o) for (const b of beats(o)) { any = true; const s = bank[b.kind], from = Math.round((at + b.at) * R); for (let k = 0; k < s.length && from + k < mix.length; k++) mix[from + k] += s[k] / 32768; } at += secs[i]; });
  if (!any) return null; const pcm = Buffer.alloc(mix.length * 2); mix.forEach((v, k) => pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32000), k * 2)); return pcm;
}

/** One scene = one cached clip with its own zoom, captions and soft edges. */
export async function renderScene(p: Project, tier: Tier, i: number, handle: string): Promise<string> {
  const s = p.scenes[i], last = i === p.scenes.length - 1, shot = shotOf(p, i, tier, handle); if (shot) return renderStage(shot, tier, s.voice[tier]!.key);
  const { media, voice, seconds, key } = scenePlan(s, tier, i, last, handle), t = T[tier], st = store();
  if (await st.hasFile(key)) return key;
  await withDir(async d => {
    await fonts(d.path);
    const video = media.kind === 'video', src = video ? 'in.mp4' : 'in.jpg', n = Math.round(seconds * t.fps);
    await d.write(src, await st.getFile(media.key));
    await d.write('c.ass', sceneAss(s, voice.words, seconds, handle));
    const cover = (w: number, h: number) => `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=bicubic,crop=${w}:${h}`;
    const u = `(1-pow(1-on/${n},2))`; // ease-out
    const zoom = [`1.02+0.13*${u}`, `1.15-0.13*${u}`, '1.13', '1.13'][i % 4];
    const x = i % 4 === 2 ? `(iw-iw/zoom)*${u}` : i % 4 === 3 ? `(iw-iw/zoom)*(1-${u})` : '(iw-iw/zoom)/2';
    const vf = [
      video ? `${cover(t.w, t.h)},fps=${t.fps}` : `${cover(t.w * t.up * 1.5 & ~1, t.h * t.up * 1.5 & ~1)},zoompan=z='${zoom}':x='${x}':y='(ih-ih/zoom)*0.4':d=${n}:s=${t.w}x${t.h}:fps=${t.fps}`,
      s.type === 'text_card' ? 'eq=brightness=-0.1:contrast=0.75:saturation=0.8,boxblur=3:1' : 'eq=saturation=1.06:contrast=1.03',
      'ass=c.ass:fontsdir=f',
      i === 0 ? '' : 'fade=t=in:st=0:d=0.14',
      last ? `fade=t=out:st=${(seconds - .3).toFixed(3)}:d=0.3` : `fade=t=out:st=${(seconds - .12).toFixed(3)}:d=0.12`,
      'setsar=1,format=yuv420p',
    ].filter(Boolean).join(',');
    await ffmpeg([...(video ? ['-stream_loop', '-1'] : []), '-i', src, '-vf', vf, '-frames:v', String(n), '-an', '-c:v', 'libx264', ...t.x264, '-profile:v', 'high', '-g', String(t.fps * 2), '-video_track_timescale', '90000', 'o.mp4'], d.path);
    await st.putFile(key, await d.read('o.mp4'), 'video/mp4');
  });
  return key;
}

/** Joins ready clips without re-encoding the picture, then mixes voice and music with ducking. */
export async function assemble(p: Project, tier: Tier, ch: Channel): Promise<string> {
  const st = store(), clips = p.scenes.map(s => s.clip[tier]!), voices = p.scenes.map(s => s.voice[tier]!), secs = p.scenes.map(s => sceneSeconds(s.voice[tier]!.seconds, tier, s.type === 'story' ? s.stage : undefined));
  const key = `out/${tier}-${hash(VERSION, clips, voices.map(v => v.key), secs, ch.music, p.scenes.some(s => s.type === 'story') ? 'sfx1' : '')}.mp4`;
  if (await st.hasFile(key)) return key;
  const total = secs.reduce((a, b) => a + b, 0), music = ch.music !== 'none';
  const sfx = await effects(p, tier, secs);
  await withDir(async d => {
    if (sfx) await d.write('s.pcm', sfx);
    await Promise.all(clips.map(async (k, i) => d.write(`${i}.mp4`, await st.getFile(k))));
    await Promise.all(voices.map(async (v, i) => d.write(`${i}.wav`, await st.getFile(v.key))));
    await d.write('l.txt', clips.map((_, i) => `file '${i}.mp4'`).join('\n'));
    if (music) await copyFile(path.join(root(), 'assets/music', ch.music + '.mp3'), path.join(d.path, 'm.mp3'));
    const n = voices.length, fc = [
      ...voices.map((_, i) => `[${i + 1}:a]aresample=48000,aformat=channel_layouts=mono,apad,atrim=0:${secs[i].toFixed(5)},asetpts=N/SR/TB[v${i}]`),
      `${voices.map((_, i) => `[v${i}]`).join('')}concat=n=${n}:v=0:a=1,highpass=f=70,acompressor=threshold=0.12:ratio=3:attack=8:release=160:makeup=1.6,aformat=channel_layouts=stereo${music ? ',asplit[v][sc]' : '[mix]'}`,
      ...(music ? [
        `[${n + 1}:a]aresample=48000,volume=0.42,atrim=0:${total.toFixed(5)},afade=t=in:d=0.4,afade=t=out:st=${Math.max(0, total - 1.2).toFixed(3)}:d=1.2[m]`,
        '[m][sc]sidechaincompress=threshold=0.02:ratio=9:attack=15:release=380[duck]',
        '[v][duck]amix=inputs=2:duration=first:normalize=0[mix]',
      ] : []),
      ...(sfx ? [`[${n + 1 + (music ? 1 : 0)}:a]volume=0.32,aformat=channel_layouts=stereo[fx]`, '[mix][fx]amix=inputs=2:duration=first:normalize=0[mix2]'] : []),
      `[${sfx ? 'mix2' : 'mix'}]loudnorm=I=-14:TP=-1.5:LRA=9,aresample=48000[a]`,
    ];
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', 'l.txt', ...voices.flatMap((_, i) => ['-i', `${i}.wav`]), ...(music ? ['-stream_loop', '-1', '-i', 'm.mp3'] : []), ...(sfx ? ['-f', 's16le', '-ar', '48000', '-ac', '1', '-i', 's.pcm'] : []),
      '-filter_complex', fc.join(';'), '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', tier === 'final' ? '192k' : '96k', '-t', total.toFixed(5), '-movflags', '+faststart', 'o.mp4'], d.path);
    await st.putFile(key, await d.read('o.mp4'), 'video/mp4');
  });
  return key;
}

export async function renderCover(p: Project): Promise<string> {
  const v = p.scenes[0].visual!, title = p.script!.title, key = `cover/${hash(VERSION, v.key, title)}.jpg`, st = store();
  if (await st.hasFile(key)) return key;
  const shot = p.scenes[0].voice.final && shotOf(p, 0, 'final', '');
  if (shot) { await st.putFile(key, coverArt(shot, title), 'image/jpeg'); return key; }
  await withDir(async d => {
    await fonts(d.path); await d.write('in', await st.getFile(v.key)); await d.write('c.ass', coverAss(title));
    await ffmpeg(['-i', 'in', '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,eq=brightness=-0.06,ass=c.ass:fontsdir=f', '-frames:v', '1', '-update', '1', '-q:v', '2', 'o.jpg'], d.path);
    await st.putFile(key, await d.read('o.jpg'), 'image/jpeg');
  });
  return key;
}
