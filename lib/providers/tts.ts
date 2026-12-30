import { cfg, PRICE } from '../config.ts';
import { book, hash } from '../cost.ts';
import { store } from '../store.ts';
import { ffmpeg, withDir, wavSeconds } from '../media/ffmpeg.ts';
import { isOwner, tenant } from '../tenant.ts';
import type { Lang, Narrator, Voice, Word } from '../types.ts';
import { ApiError, call } from './http.ts';

export interface Tts { synth(o: { text: string; lang: Lang; key: string; projectId: string }): Promise<Voice> }

const wav = (pcm: Buffer, rate: number) => {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
};

/** No timestamps from the engine: spread words by length over the spoken part. */
export const guessWords = (text: string, seconds: number): Word[] => {
  const ws = text.split(/\s+/).filter(Boolean), w = ws.map(x => x.length + 2 + (/[.!?…]$/.test(x) ? 4 : /[,;:]$/.test(x) ? 2 : 0)), sum = w.reduce((a, b) => a + b, 0);
  let t = 0; return ws.map((x, i) => { const s = t; t += w[i] / sum * seconds; return { w: x, s, e: t }; });
};

/* ---------- draft: eSpeak NG compiled to WebAssembly. Free, offline, speaks Russian, Kazakh and English ---------- */
type Speak = { set_voice(v: string): number; set_rate(n: number): void; synthesize(t: string, cb: (a: Int16Array | null) => number): void; get_samplerate(): number };
let engine: Promise<Speak> | null = null;
export const draftTts: Tts = {
  async synth({ text, lang, key }) {
    engine ??= import('@echogarden/espeak-ng-emscripten').then(async m => { const M = await m.default(); return new M.eSpeakNGWorker() as Speak; });
    const w = await engine, parts: Buffer[] = [];
    w.set_voice({ ru: 'ru', kk: 'kk', en: 'en-us' }[lang]); w.set_rate(155);
    w.synthesize(text, a => { if (a?.length) parts.push(Buffer.from(new Int16Array(a).buffer)); return 0; });
    const data = wav(Buffer.concat(parts), w.get_samplerate()), seconds = wavSeconds(data);
    await store().putFile(key, data, 'audio/wav');
    return { key, seconds, words: guessWords(text, seconds) };
  },
};

/* ---------- live voice through Vercel AI Gateway: no extra key, paid from the free monthly credit ---------- */
const ELEVEN: Record<Narrator, string> = { m: 'CwhRBWXzGAHq8TQ4Fs17', m2: 'JBFqnCBsd6RMkjVDRZzb', f: 'hpp4J3VqNfWAUOO0d1Us', f2: 'EXAVITQu4vr4xnSDxMaL' }, OPENAI: Record<Narrator, string> = { m: 'onyx', m2: 'echo', f: 'nova', f2: 'shimmer' };
/** Best first. The owner gets the full model, others start with the lighter one, so the shared free credit lasts longer. */
const MODELS = [
  { model: 'elevenlabs/eleven-v4', usd: 0.08 / 1000, voices: ELEVEN, langs: ['ru', 'kk', 'en'], owner: true },
  { model: 'elevenlabs/eleven-v4-turbo', usd: 0.04 / 1000, voices: ELEVEN, langs: ['ru', 'kk', 'en'] },
  { model: 'openai/tts-1-hd', usd: 0.03 / 1000, voices: OPENAI, langs: ['ru', 'en'] },
];
const models = (lang: Lang) => MODELS.filter(m => m.langs.includes(lang) && (!m.owner || isOwner()));
const STT = { model: 'openai/whisper-1', usdPerSec: 0.0001 };
const gateway = async (kind: 'speech' | 'transcription', model: string, body: object) => (await call(`https://ai-gateway.vercel.sh/v4/ai/${kind}-model`, { name: 'Vercel AI Gateway', method: 'POST', timeout: 60_000, retries: 1, headers: { authorization: `Bearer ${cfg.gatewayToken}`, 'content-type': 'application/json', 'ai-gateway-protocol-version': '0.0.1', [`ai-${kind}-model-specification-version`]: '4', 'ai-model-id': model }, body: JSON.stringify(body) })).json();

type Heard = { text: string; startSecond: number; endSecond: number };
/** The recogniser may spell words differently («40» and «сорок»), so times are carried over by position in the line, not by matching words. */
export function alignWords(line: string, heard: Heard[], seconds: number): Word[] | null {
  const len = (s: string) => Math.max(1, s.replace(/[^\p{L}\p{N}]/gu, '').length), ws = line.split(/\s+/).filter(Boolean), hs = heard.filter(h => h.endSecond > h.startSecond && /[\p{L}\p{N}]/u.test(h.text)); if (!ws.length || !hs.length) return null;
  const total = ws.reduce((a, w) => a + len(w), 0), all = hs.reduce((a, h) => a + len(h.text), 0); if (all < total * .4 || all > total * 2.5) return null;
  const time = (p: number) => { let x = p * all; for (const h of hs) { const n = len(h.text); if (x <= n) return h.startSecond + (h.endSecond - h.startSecond) * x / n; x -= n; } return hs.at(-1)!.endSecond; };
  let at = 0; const r = ws.map(w => { const s = time((at + .02) / total); at += len(w); return { w, s, e: time((at - .02) / total) }; });
  return r.every((w, i) => w.e >= w.s && w.e <= seconds + .5 && (!i || w.s >= r[i - 1].s)) ? r : null;
}
export const liveKey = (text: string, lang: Lang, who: Narrator) => `voice/${hash('live', 2, models(lang)[0].model, who, lang, text)}.wav`;
export const liveTts = (who: Narrator): Tts => ({
  async synth({ text, lang, key, projectId }) {
    let mp3: Buffer | null = null, err: unknown;
    for (const v of models(lang)) {
      const id = `tts/${hash(key, v.model, Date.now())}`;
      await book(projectId, id, 'Живой голос', text.length * v.usd);
      try { const r = await gateway('speech', v.model, { text, voice: v.voices[who], outputFormat: 'mp3', language: lang }) as { audio: string }; if (!r.audio) throw new Error('Пустой ответ'); mp3 = Buffer.from(r.audio, 'base64'); await store().setSpend(id, { status: 'done' }); break; }
      catch (e) { err = e; if (e instanceof ApiError) await store().setSpend(id, { status: 'refunded' }); }
    }
    if (!mp3) throw err ?? new Error('Нет голоса для этого языка');
    // Breath before and after the line would make the cuts feel slow.
    const trim = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse';
    const data = await withDir(async d => { await d.write('a.mp3', mp3!); await ffmpeg(['-i', 'a.mp3', '-af', trim, '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', '-map_metadata', '-1', '-fflags', '+bitexact', 'a.wav'], d.path); return d.read('a.wav'); });
    const seconds = wavSeconds(data); if (seconds < .2) throw new Error('Голос вернул тишину');
    await store().putFile(key, data, 'audio/wav');
    let words: Word[] | null = null;
    try {
      const id = `stt/${hash(key, Date.now())}`; await book(projectId, id, 'Субтитры по словам', seconds * STT.usdPerSec);
      const r = await gateway('transcription', STT.model, { audio: data.toString('base64'), mediaType: 'audio/wav', providerOptions: { openai: { language: lang, timestampGranularities: ['word'] } } }) as { segments?: Heard[]; words?: Heard[] };
      await store().setSpend(id, { status: 'done' }); words = alignWords(text, r.words?.length ? r.words : r.segments ?? [], seconds);
    } catch (e) { console.error('word times', (e as Error).message); }
    return { key, seconds, words: words ?? guessWords(text, seconds) };
  },
});

const SAMPLE: Record<Lang, string> = { ru: 'Привет! Так будет звучать твоё видео. Ну что, начнём?', kk: 'Сәлем! Сенің видеоң осылай естіледі. Ал, бастайық па?', en: 'Hi! This is how your video will sound. Ready to start?' };
/** A short phrase to choose a voice by ear. Recorded once, then played from storage. */
export async function voiceSample(who: Narrator, lang: Lang): Promise<string> {
  const text = SAMPLE[lang], key = liveKey(text, lang, who); if (!await store().hasFile(key)) await liveTts(who).synth({ text, lang, key, projectId: (isOwner() ? '' : tenant().uid + '-') + 'chat-' + new Date().toISOString().slice(0, 10) }); return store().url(key);
}

/* ---------- final: ElevenLabs, with real character timings for the captions ---------- */
export const elevenTts = (voiceId: string): Tts => ({
  async synth({ text, lang, key, projectId }) {
    await book(projectId, key, 'Финальный голос', text.length / 1000 * PRICE.ttsPer1k);
    let r: { audio_base64: string; alignment: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] } | null };
    try {
      r = await (await call(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`, {
        name: 'ElevenLabs', method: 'POST', timeout: 120_000, headers: { 'xi-api-key': cfg.elevenKey, 'content-type': 'application/json' },
        body: JSON.stringify({ text, model_id: cfg.elevenModel, ...(cfg.elevenModel.includes('multilingual_v2') ? {} : { language_code: lang }) }),
      })).json();
    } catch (e) { await store().setSpend(key, { status: 'refunded' }); throw e; }
    await store().setSpend(key, { status: 'done' });
    const data = await withDir(async d => { await d.write('a.mp3', Buffer.from(r.audio_base64, 'base64')); await ffmpeg(['-i', 'a.mp3', '-ac', '1', '-ar', '44100', '-c:a', 'pcm_s16le', '-map_metadata', '-1', '-fflags', '+bitexact', 'a.wav'], d.path); return d.read('a.wav'); });
    await store().putFile(key, data, 'audio/wav');
    const seconds = wavSeconds(data), words: Word[] = [], a = r.alignment;
    if (a) { let cur: Word | null = null; a.characters.forEach((c, i) => { if (/\s/.test(c)) { cur = null; return; } if (!cur) words.push(cur = { w: '', s: a.character_start_times_seconds[i], e: 0 }); cur.w += c; cur.e = a.character_end_times_seconds[i]; }); }
    return { key, seconds, words: words.length ? words : guessWords(text, seconds) };
  },
});
