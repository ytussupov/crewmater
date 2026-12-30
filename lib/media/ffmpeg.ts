import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import bin from 'ffmpeg-static';

/** Arguments are passed as an array, never through a shell. File names are relative to `cwd`. */
export const ffmpeg = (args: string[], cwd: string, timeout = 200_000) => new Promise<string>((ok, no) => {
  const p = spawn(process.env.FFMPEG_PATH || (bin as unknown as string), ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', ...args], { cwd });
  let err = ''; p.stderr.on('data', d => err = (err + d).slice(-3000));
  const t = setTimeout(() => p.kill('SIGKILL'), timeout);
  p.on('error', e => { clearTimeout(t); no(e); });
  p.on('close', c => { clearTimeout(t); if (c === 0) ok(err); else no(new Error('FFmpeg: ' + (err.trim().split('\n').slice(-3).join(' ') || 'прерван по времени'))); });
});

/** Feeds raw frames to FFmpeg one by one, waiting when it falls behind, so memory stays flat. */
export const ffmpegFrames = (args: string[], cwd: string, count: number, frame: (i: number) => Buffer, timeout = 240_000) => new Promise<void>((ok, no) => {
  const p = spawn(process.env.FFMPEG_PATH || (bin as unknown as string), ['-hide_banner', '-y', '-loglevel', 'error', ...args], { cwd, stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '', dead = false; p.stderr.on('data', d => err = (err + d).slice(-3000)); p.stdin.on('error', () => { dead = true; });
  const t = setTimeout(() => p.kill('SIGKILL'), timeout);
  p.on('error', e => { dead = true; clearTimeout(t); no(e); });
  p.on('close', c => { dead = true; clearTimeout(t); if (c === 0) ok(); else no(new Error('FFmpeg: ' + (err.trim().split('\n').slice(-3).join(' ') || 'прерван по времени'))); });
  (async () => { for (let i = 0; i < count && !dead; i++) { if (!p.stdin.write(Buffer.from(frame(i)))) await new Promise<void>(r => { const f = () => { p.stdin.off('drain', f); p.off('close', f); r(); }; p.stdin.once('drain', f); p.once('close', f); }); else if (i % 8 === 7) await new Promise(r => setImmediate(r)); } p.stdin.end(); })().catch(e => { p.kill('SIGKILL'); no(e); });
});

export async function withDir<T>(f: (d: { path: string; write(n: string, b: Buffer | string): Promise<void>; read(n: string): Promise<Buffer> }) => Promise<T>): Promise<T> {
  const p = await mkdtemp(path.join(os.tmpdir(), 'sc-'));
  try { return await f({ path: p, write: (n, b) => writeFile(path.join(p, n), b), read: n => readFile(path.join(p, n)) }); }
  finally { await rm(p, { recursive: true, force: true }); }
}

/** Duration from the RIFF chunks, so no ffprobe is needed. */
export function wavSeconds(b: Buffer): number {
  const rate = b.readUInt32LE(28);
  for (let i = 12; i + 8 <= b.length;) { const n = b.readUInt32LE(i + 4); if (b.toString('latin1', i, i + 4) === 'data') return Math.min(n, b.length - i - 8) / rate; i += 8 + n + (n % 2); }
  throw new Error('Повреждённый WAV');
}
