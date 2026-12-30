/** Draws animated scenes: flat characters, places, props, phones, chats, lists and numbers. 1080 × 1920, scaled by the caller. */
import { createCanvas, GlobalFonts, type Canvas, type SKRSContext2D } from '@napi-rs/canvas';
import path from 'node:path';
import type { Actor, Stage, Word } from '../types.ts';
import { groups } from './captions.ts';

export const STAGE_VERSION = 4; // bump after changing the look
type C = SKRSContext2D;
const FONT = 'SCMontserrat';
let ready = false;
const font = () => { if (!ready) { GlobalFonts.registerFromPath(path.join(process.cwd(), 'assets/fonts/Montserrat-ExtraBold.ttf'), FONT); ready = true; } };

const INK = '#2b1712', CREAM = '#fff3df', SUN = '#f7c244', RED = '#e2513a', TEAL = '#2a9d8a', BLUE = '#3f6fe0';
const PAL: Record<Stage['bg'], [string, string, string, string]> = { // light, middle, edge, ground
  rust: ['#c4622f', '#83391b', '#3a140a', '#5a2712'], amber: ['#d08a2c', '#8f5414', '#3b1f06', '#6b3d10'], navy: ['#3e6597', '#1f3a63', '#0b1730', '#15294a'], plum: ['#a1476a', '#6a2447', '#2c0c20', '#4a1833'],
  teal: ['#3f9a86', '#1f5f56', '#0a2a27', '#174a43'], violet: ['#5b45b8', '#2f2275', '#110b33', '#221858'], orange: ['#ee8a3c', '#c25519', '#5a1f06', '#8f3a10'], forest: ['#5f9450', '#33602f', '#122a12', '#264a24'], slate: ['#66758c', '#364154', '#141a26', '#262f40'],
};
const SKIN = { light: '#f3c79f', tan: '#dba06c', brown: '#a86e43', dark: '#734627' }, HAIR = { black: '#2a1c1a', brown: '#5a3222', blond: '#dca54a', red: '#b4522a', grey: '#a9a6a3' };
const SHIRT = { teal: '#2a9d8a', red: '#d9503c', blue: '#3f6fe0', yellow: '#f0b23a', grey: '#8d929c', purple: '#7d5bd0', green: '#5a9e4b', white: '#f4ead9' };

/* ---------- time ---------- */
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const out = (x: number) => 1 - (1 - clamp(x)) ** 3;
/** 0 before t0, overshoots a little, settles at 1. */
const pop = (t: number, t0: number, d = .42) => { const x = clamp((t - t0) / d); if (x <= 0) return 0; const c = 1.9; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]/gu, '');
/** When the voice reaches a word. Endings change in Russian and Kazakh, so the beginning is compared. */
function cue(words: Word[], phrase: string, fallback: number): number {
  for (const w of phrase.split(/\s+/).map(norm).filter(x => x.length > 2)) { const k = w.slice(0, Math.max(3, Math.min(5, w.length - 1))), hit = words.find(x => norm(x.w).startsWith(k)); if (hit) return hit.s; }
  return fallback;
}

/* ---------- shapes ---------- */
const rr = (c: C, x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); c.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); };
const fs = (c: C, fill: string | null, line = 7, stroke = INK) => { if (fill) { c.fillStyle = fill; c.fill(); } if (line) { c.lineWidth = line; c.strokeStyle = stroke; c.lineJoin = 'round'; c.stroke(); } };
const box = (c: C, x: number, y: number, w: number, h: number, r: number, fill: string, line = 7) => { rr(c, x, y, w, h, r); fs(c, fill, line); };
const dot = (c: C, x: number, y: number, r: number, fill: string, line = 0) => { c.beginPath(); c.arc(x, y, r, 0, 7); fs(c, fill, line); };
const poly = (c: C, p: number[], fill: string, line = 7) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) i ? c.lineTo(p[i], p[i + 1]) : c.moveTo(p[i], p[i + 1]); c.closePath(); fs(c, fill, line); };
const limb = (c: C, p: number[], w: number, color: string) => { for (const [ww, s] of [[w + 13, INK], [w, color]] as const) { c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[2], p[3]); c.lineTo(p[4], p[5]); c.lineWidth = ww; c.strokeStyle = s; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(); } };
const at = (c: C, x: number, y: number, s: number, rot: number, f: () => void) => { if (s <= 0) return; c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s); f(); c.restore(); };
const text = (c: C, s: string, x: number, y: number, size: number, color: string, align: 'left' | 'center' | 'right' = 'center') => { c.font = `${size}px ${FONT}`; c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = color; c.fillText(s, x, y); };
const width = (c: C, s: string, size: number) => { c.font = `${size}px ${FONT}`; return c.measureText(s).width; };
/** Breaks into lines and shrinks until everything fits. Text never leaves its box. */
function fit(c: C, s: string, w: number, rows: number, max: number, min = 24): { lines: string[]; size: number } {
  for (let size = max; ; size -= 2) {
    const lines: string[] = []; let l = '';
    for (const x of s.trim().split(/\s+/)) { const n = l ? l + ' ' + x : x; if (l && width(c, n, size) > w) { lines.push(l); l = x; } else l = n; }
    if (l) lines.push(l);
    if ((lines.length <= rows && lines.every(x => width(c, x, size) <= w)) || size <= min) return { lines: lines.slice(0, rows), size };
  }
}
const block = (c: C, s: string, x: number, y: number, w: number, rows: number, max: number, color: string, align: 'left' | 'center' = 'center') => { const f = fit(c, s, w, rows, max), h = f.size * 1.16; f.lines.forEach((l, i) => text(c, l, x, y + (i - (f.lines.length - 1) / 2) * h, f.size, color, align)); return f.lines.length * h; };
/** A label. Kept inside the frame whatever its text. */
function pill(c: C, s: string, x: number, y: number, k: number, fill: string, color: string, max = 46, w = 760) {
  if (k <= 0) return; const f = fit(c, s.toUpperCase(), w, 2, max, 28), tw = Math.max(...f.lines.map(l => width(c, l, f.size))), W = tw + f.size * 1.5, H = f.lines.length * f.size * 1.12 + f.size * .85, cx = clamp(x, 60 + W / 2, 1000 - W / 2);
  at(c, cx, y, k, 0, () => { c.save(); c.shadowColor = '#00000070'; c.shadowOffsetY = 9; rr(c, -W / 2, -H / 2, W, H, f.lines.length > 1 ? 30 : H / 2); c.fillStyle = fill; c.fill(); c.restore(); f.lines.forEach((l, i) => text(c, l, 0, (i - (f.lines.length - 1) / 2) * f.size * 1.12 + 2, f.size, color)); });
}
const TONE: Record<Stage['labels'][number]['tone'], [string, string]> = { good: [TEAL, '#fff'], bad: [RED, '#fff'], key: [SUN, INK], note: [CREAM, INK] };

/* ---------- props, each about 200 px, centre at 0,0 ---------- */
const P: Record<string, (c: C, t: number) => void> = {
  phone: c => { box(c, -52, -95, 104, 190, 20, '#33405c'); box(c, -40, -74, 80, 138, 6, '#9fd3ff', 0); dot(c, 0, 80, 7, '#dfe6f2'); },
  wallet: c => { box(c, -90, -58, 180, 118, 20, '#9a5527'); box(c, 26, -20, 72, 44, 14, '#7c3f1a'); dot(c, 52, 2, 8, SUN); },
  suitcase: c => { box(c, -32, -108, 64, 46, 12, '#00000000', 12); box(c, -78, -76, 156, 172, 18, '#ef8b36'); box(c, -78, -8, 156, 22, 0, '#c9661d', 0); rr(c, -78, -76, 156, 172, 18); fs(c, null, 7); },
  money: c => { for (let i = 4; i >= 0; i--) at(c, i * -9 + 14, i * 7 - 12, 1, .12 - i * .05, () => { box(c, -92, -48, 184, 96, 8, '#7fc08a', 6); if (!i) { dot(c, 0, 0, 27, '#5ea56c', 5); text(c, '₸', 0, 2, 34, '#eefbe9'); } }); },
  coin: c => { dot(c, 0, 0, 84, SUN, 8); dot(c, 0, 0, 60, '#e5a51f'); text(c, '₸', 0, 4, 78, CREAM); },
  card: c => { box(c, -100, -62, 200, 126, 16, BLUE); box(c, -100, -34, 200, 26, 0, '#26409a', 0); box(c, -78, 16, 62, 14, 5, '#dbe5ff', 0); rr(c, -100, -62, 200, 126, 16); fs(c, null, 7); },
  document: c => { box(c, -72, -98, 144, 196, 10, CREAM); for (let i = 0; i < 5; i++) box(c, -48, -64 + i * 30, i === 4 ? 56 : 96, 11, 5, '#d8c3a5', 0); dot(c, 34, 66, 18, RED); },
  passport: c => { box(c, -70, -94, 140, 188, 14, '#2d5fa8'); dot(c, 0, -14, 34, '#00000000', 6); c.strokeStyle = SUN; c.lineWidth = 6; c.beginPath(); c.arc(0, -14, 34, 0, 7); c.moveTo(-34, -14); c.lineTo(34, -14); c.stroke(); box(c, -36, 44, 72, 12, 5, SUN, 0); },
  laptop: c => { box(c, -100, -76, 200, 126, 12, '#4a5369'); box(c, -86, -63, 172, 100, 4, '#a7dcff', 0); poly(c, [-126, 74, -104, 50, 104, 50, 126, 74], '#8d98ad'); },
  book: c => { poly(c, [0, -58, -98, -80, -98, 60, 0, 82], '#e2513a'); poly(c, [0, -58, 98, -80, 98, 60, 0, 82], '#c43f2b'); for (let i = 0; i < 3; i++) { box(c, -80, -44 + i * 28, 58, 8, 4, '#ffd9c9', 0); box(c, 22, -44 + i * 28, 58, 8, 4, '#ffd9c9', 0); } },
  clock: (c, t) => { dot(c, 0, 0, 92, CREAM, 9); for (let i = 0; i < 12; i++) at(c, 0, 0, 1, i * Math.PI / 6, () => box(c, -3, -78, 6, i % 3 ? 10 : 18, 2, INK, 0)); c.strokeStyle = INK; c.lineCap = 'round'; c.lineWidth = 11; c.beginPath(); c.moveTo(0, 0); c.lineTo(34 * Math.cos(t * .25 - 1), 34 * Math.sin(t * .25 - 1)); c.stroke(); c.strokeStyle = RED; c.lineWidth = 7; c.beginPath(); c.moveTo(0, 0); c.lineTo(62 * Math.cos(t * 3 - 1.5), 62 * Math.sin(t * 3 - 1.5)); c.stroke(); dot(c, 0, 0, 9, INK); },
  calendar: c => { box(c, -88, -78, 176, 170, 16, CREAM); box(c, -88, -78, 176, 48, 16, RED); for (let i = 0; i < 9; i++) box(c, -66 + i % 3 * 50, -12 + Math.floor(i / 3) * 33, 32, 20, 5, i === 4 ? TEAL : '#dcc9ac', 0); for (const x of [-44, 44]) box(c, x - 7, -98, 14, 38, 7, INK, 0); },
  key: c => { dot(c, -52, 0, 46, SUN, 8); dot(c, -52, 0, 17, INK); box(c, -8, -13, 116, 26, 6, SUN); box(c, 62, 8, 16, 34, 4, SUN); box(c, 88, 8, 16, 26, 4, SUN); },
  house: c => { box(c, -76, -20, 152, 116, 6, '#ffe2b8'); poly(c, [-104, -14, 0, -104, 104, -14], RED); box(c, -22, 28, 44, 68, 6, '#8a4a25'); box(c, 34, 8, 30, 30, 4, '#9fd3ff', 5); },
  car: c => { poly(c, [-62, -14, -36, -62, 40, -62, 70, -14], '#9fd3ff'); box(c, -110, -16, 220, 66, 22, RED); for (const x of [-60, 60]) { dot(c, x, 52, 28, '#2f2f38', 6); dot(c, x, 52, 11, '#c9ced8'); } dot(c, 100, 8, 9, SUN); },
  plane: (c, t) => at(c, 0, Math.sin(t * 2) * 6, 1, -.18, () => { poly(c, [-14, 6, -58, 78, -26, 78, 40, 8], '#8fb3e6'); poly(c, [-96, -4, -118, -58, -88, -58, -54, -10], '#5c8ad6'); rr(c, -108, -26, 220, 54, 27); fs(c, CREAM); for (let i = 0; i < 4; i++) dot(c, -48 + i * 32, -4, 7, BLUE); poly(c, [-10, -20, -44, -76, -18, -76, 34, -22], '#8fb3e6'); }),
  coffee: (c, t) => { box(c, -62, -36, 116, 112, 22, CREAM); c.beginPath(); c.arc(60, 14, 28, -1.4, 1.4); fs(c, null, 13); box(c, -50, -26, 92, 18, 8, '#7a4524', 0); for (const x of [-30, 0, 30]) { c.beginPath(); c.moveTo(x, -52); c.bezierCurveTo(x + 14 * Math.sin(t * 2 + x), -70, x - 12, -84, x + 6 * Math.sin(t * 2), -104); c.lineWidth = 6; c.strokeStyle = '#ffffff90'; c.stroke(); } },
  food: c => { c.beginPath(); c.arc(0, -8, 84, Math.PI, 0); c.closePath(); fs(c, '#e59a3d'); box(c, -92, -8, 184, 20, 10, '#6fae4a'); box(c, -86, 12, 172, 26, 10, '#7b3f22'); box(c, -84, 36, 168, 36, 16, '#e59a3d'); for (const [x, y] of [[-34, -52], [6, -64], [40, -44]]) box(c, x, y, 14, 7, 4, CREAM, 0); },
  pill: c => at(c, 0, 0, 1, -.6, () => { rr(c, -92, -36, 184, 72, 36); fs(c, CREAM); c.save(); rr(c, -92, -36, 184, 72, 36); c.clip(); c.fillStyle = RED; c.fillRect(-92, -36, 92, 72); c.restore(); rr(c, -92, -36, 184, 72, 36); fs(c, null, 7); }),
  heart: (c, t) => at(c, 0, 0, 1 + Math.max(0, Math.sin(t * 7)) * .07, 0, () => { c.beginPath(); c.moveTo(0, 84); c.bezierCurveTo(-138, -6, -84, -106, 0, -46); c.bezierCurveTo(84, -106, 138, -6, 0, 84); fs(c, RED, 8); }),
  brain: c => { for (const [x, y, r] of [[-44, -26, 46], [-52, 22, 42], [-14, -48, 44], [44, -26, 46], [52, 22, 42], [14, -48, 44], [-16, 40, 42], [18, 40, 42]]) dot(c, x, y, r, '#f29aa6', 14); for (const [x, y, r] of [[-44, -26, 44], [-52, 22, 40], [-14, -48, 42], [44, -26, 44], [52, 22, 40], [14, -48, 42], [-16, 40, 40], [18, 40, 40], [0, 0, 50]]) dot(c, x, y, r, '#f29aa6'); c.strokeStyle = '#c9657a'; c.lineWidth = 7; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, -84); c.lineTo(0, 74); c.moveTo(-74, 0); c.quadraticCurveTo(-44, -24, -28, 6); c.moveTo(74, 0); c.quadraticCurveTo(44, -24, 28, 6); c.moveTo(-50, 46); c.quadraticCurveTo(-34, 28, -20, 44); c.moveTo(50, 46); c.quadraticCurveTo(34, 28, 20, 44); c.stroke(); },
  bulb: (c, t) => { const g = .55 + Math.sin(t * 4) * .15; for (let i = 0; i < 8; i++) at(c, 0, -16, 1, i * Math.PI / 4, () => { c.globalAlpha = g; box(c, -5, -128, 10, 28, 5, SUN, 0); c.globalAlpha = 1; }); dot(c, 0, -16, 68, SUN, 8); box(c, -30, 42, 60, 50, 12, '#aeb5c2'); },
  lock: c => { c.beginPath(); c.arc(0, -30, 44, Math.PI, 0); c.lineTo(44, 4); c.moveTo(-44, -30); c.lineTo(-44, 4); c.lineWidth = 27; c.strokeStyle = INK; c.stroke(); c.lineWidth = 13; c.strokeStyle = '#c3cad6'; c.stroke(); box(c, -72, -6, 144, 104, 18, SUN); dot(c, 0, 38, 14, INK); box(c, -6, 40, 12, 32, 5, INK, 0); },
  shield: c => { c.beginPath(); c.moveTo(0, -100); c.lineTo(84, -68); c.lineTo(78, 14); c.quadraticCurveTo(62, 74, 0, 102); c.quadraticCurveTo(-62, 74, -78, 14); c.lineTo(-84, -68); c.closePath(); fs(c, TEAL, 8); c.beginPath(); c.moveTo(-34, 0); c.lineTo(-8, 28); c.lineTo(40, -30); c.lineWidth = 17; c.strokeStyle = '#fff'; c.lineCap = 'round'; c.stroke(); },
  chart: (c, t) => { [.35, .5, .72, 1].forEach((h, i) => { const H = 168 * h * out((t - .2 - i * .12) / .5); if (H > 2) box(c, -98 + i * 52, 84 - H, 40, H, 7, [BLUE, TEAL, SUN, RED][i], 6); }); box(c, -110, 84, 222, 10, 5, CREAM, 0); },
  target: c => { [[94, RED], [68, CREAM], [44, RED], [18, CREAM]].forEach(([r, f]) => dot(c, 0, 0, r as number, f as string, 6)); c.beginPath(); c.moveTo(4, -4); c.lineTo(86, -86); c.lineWidth = 11; c.strokeStyle = INK; c.stroke(); poly(c, [70, -104, 72, -74, 104, -72, 124, -94], SUN, 5); },
  gift: c => { box(c, -80, -30, 160, 124, 8, RED); box(c, -92, -54, 184, 42, 8, '#ee6a53'); box(c, -14, -54, 28, 148, 0, SUN, 0); for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 32, -74, 34, 19, s * -.45, 0, 7); fs(c, SUN, 6); } },
  cart: c => { c.beginPath(); c.moveTo(-112, -72); c.lineTo(-80, -72); c.lineTo(-52, 34); c.lineTo(70, 34); c.lineWidth = 14; c.strokeStyle = CREAM; c.lineJoin = 'round'; c.stroke(); poly(c, [-74, -50, 96, -50, 74, 14, -58, 14], BLUE); for (const x of [-36, 54]) dot(c, x, 66, 17, CREAM, 6); },
  bag: c => { c.beginPath(); c.arc(0, -50, 36, Math.PI, 0); c.lineWidth = 13; c.strokeStyle = INK; c.stroke(); poly(c, [-78, -46, 78, -46, 92, 94, -92, 94], '#d56aa0'); dot(c, -36, -22, 7, INK); dot(c, 36, -22, 7, INK); },
  camera: c => { box(c, -36, -78, 72, 40, 10, '#525c72'); box(c, -100, -52, 200, 130, 22, '#3a4257'); dot(c, 0, 12, 47, '#c6d3e6', 7); dot(c, 0, 12, 28, BLUE); dot(c, 72, -26, 9, RED); },
  mic: c => { box(c, -36, -104, 72, 124, 36, '#aab3c4'); c.beginPath(); c.arc(0, -10, 62, .15, Math.PI - .15); c.lineWidth = 12; c.strokeStyle = CREAM; c.stroke(); box(c, -6, 52, 12, 40, 4, CREAM, 0); box(c, -42, 88, 84, 13, 6, CREAM, 0); },
  mail: c => { box(c, -98, -64, 196, 134, 12, CREAM); c.beginPath(); c.moveTo(-94, -56); c.lineTo(0, 18); c.lineTo(94, -56); fs(c, null, 7); dot(c, 92, -62, 24, RED, 6); text(c, '1', 92, -60, 28, '#fff'); },
  bell: (c, t) => at(c, 0, -80, 1, Math.sin(t * 9) * .12, () => { c.beginPath(); c.moveTo(-78, 140); c.quadraticCurveTo(-52, 104, -52, 56); c.arc(0, 56, 52, Math.PI, 0); c.quadraticCurveTo(52, 104, 78, 140); c.closePath(); fs(c, SUN, 8); dot(c, 0, 156, 17, INK); }),
  star: c => { const p: number[] = []; for (let i = 0; i < 10; i++) { const r = i % 2 ? 42 : 98, a = i * Math.PI / 5 - Math.PI / 2; p.push(Math.cos(a) * r, Math.sin(a) * r); } poly(c, p, SUN, 8); },
  fire: (c, t) => { const k = Math.sin(t * 8) * 8; c.beginPath(); c.moveTo(0, 96); c.bezierCurveTo(-104, 92, -84, -8, -36, -40); c.bezierCurveTo(-30, -14, -14, -10, -12, -28); c.bezierCurveTo(-10, -66, 6, -92, 26 + k, -110); c.bezierCurveTo(22, -62, 90, -28, 78, 34); c.bezierCurveTo(72, 78, 40, 96, 0, 96); fs(c, '#f0742c', 8); c.beginPath(); c.moveTo(0, 84); c.bezierCurveTo(-52, 80, -40, 24, 4 + k / 2, -14); c.bezierCurveTo(16, 20, 50, 34, 42, 58); c.bezierCurveTo(36, 78, 18, 84, 0, 84); fs(c, SUN, 0); },
  globe: (c, t) => { dot(c, 0, 0, 92, '#5aa8e6', 8); c.save(); c.beginPath(); c.arc(0, 0, 88, 0, 7); c.clip(); const x = (t * 18) % 240; for (const d of [-240, 0]) { c.beginPath(); c.ellipse(x + d - 40, -26, 46, 32, .4, 0, 7); c.ellipse(x + d + 44, 34, 56, 30, -.3, 0, 7); c.ellipse(x + d + 120, -40, 34, 24, 0, 0, 7); fs(c, '#6bb159', 0); } c.restore(); },
  plant: (c, t) => { const s = Math.sin(t * 1.6) * .06; for (const a of [-.75, -.32, .08, .48, .86]) at(c, 0, 20, 1, a + s, () => { c.beginPath(); c.moveTo(0, 10); c.quadraticCurveTo(-32, -58, 0, -124); c.quadraticCurveTo(32, -58, 0, 10); fs(c, '#5aa351', 6); }); poly(c, [-54, 18, 54, 18, 40, 98, -40, 98], '#c96b3c'); },
  bed: c => { box(c, -118, -58, 18, 146, 6, '#8a4a25'); box(c, -108, 8, 222, 52, 12, '#8a4a25'); box(c, -98, -20, 206, 46, 16, BLUE); box(c, -96, -42, 68, 40, 16, CREAM); text(c, 'Z', 24, -72, 48, CREAM); text(c, 'z', 62, -96, 34, CREAM); },
  gavel: (c, t) => { at(c, 18, 60, 1, -.55 + Math.max(0, Math.sin(t * 5)) * .35, () => { box(c, -10, -126, 20, 128, 8, '#a8673a'); box(c, -66, -158, 132, 62, 12, '#8a4a25'); }); box(c, -84, 66, 148, 28, 8, '#8a4a25'); },
  trophy: c => { for (const s of [-1, 1]) { c.beginPath(); c.arc(s * 58, -50, 30, 0, 7); fs(c, null, 24); c.lineWidth = 11; c.strokeStyle = SUN; c.stroke(); } c.beginPath(); c.moveTo(-62, -94); c.lineTo(62, -94); c.quadraticCurveTo(58, 18, 0, 26); c.quadraticCurveTo(-58, 18, -62, -94); c.closePath(); fs(c, SUN, 8); box(c, -12, 24, 24, 34, 3, '#e5a51f', 6); box(c, -56, 56, 112, 36, 8, '#8a4a25'); },
  search: c => { c.beginPath(); c.moveTo(34, 34); c.lineTo(92, 92); c.lineWidth = 36; c.strokeStyle = INK; c.lineCap = 'round'; c.stroke(); c.lineWidth = 21; c.strokeStyle = '#a8673a'; c.stroke(); dot(c, -16, -16, 64, '#cfeaff', 24); c.beginPath(); c.arc(-16, -16, 64, 0, 7); c.lineWidth = 12; c.strokeStyle = CREAM; c.stroke(); },
  warning: c => { poly(c, [0, -94, 104, 84, -104, 84], SUN, 14); box(c, -10, -34, 20, 66, 9, INK, 0); dot(c, 0, 56, 12, INK); },
  check: c => { dot(c, 0, 0, 92, TEAL, 8); c.beginPath(); c.moveTo(-42, 2); c.lineTo(-10, 36); c.lineTo(46, -34); c.lineWidth = 22; c.strokeStyle = '#fff'; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(); },
  cross: c => { dot(c, 0, 0, 92, RED, 8); c.lineWidth = 22; c.strokeStyle = '#fff'; c.lineCap = 'round'; c.beginPath(); c.moveTo(-34, -34); c.lineTo(34, 34); c.moveTo(34, -34); c.lineTo(-34, 34); c.stroke(); },
  question: c => { c.save(); c.shadowColor = '#0008'; c.shadowOffsetY = 8; text(c, '?', 0, 0, 210, SUN); c.restore(); },
  ant: (c, t) => { c.strokeStyle = INK; c.lineWidth = 8; c.lineCap = 'round'; for (let i = 0; i < 3; i++) { const k = Math.sin(t * 12 + i * 2) * 10; c.beginPath(); c.moveTo(-20 + i * 22, 14); c.lineTo(-38 + i * 34 + k, 62); c.moveTo(-14 + i * 22, 14); c.lineTo(-22 + i * 34 - k, 66); c.stroke(); } c.beginPath(); c.ellipse(-62, -4, 46, 34, 0, 0, 7); fs(c, '#a33e22'); dot(c, 4, 0, 26, '#a33e22', 7); dot(c, 58, -12, 34, '#a33e22', 7); dot(c, 68, -18, 7, '#fff'); c.beginPath(); c.moveTo(66, -44); c.quadraticCurveTo(76, -76, 100, -76); c.moveTo(50, -46); c.quadraticCurveTo(50, -80, 70, -94); c.lineWidth = 7; c.strokeStyle = INK; c.stroke(); },
  cat: (c, t) => { c.beginPath(); c.moveTo(66, 76); c.quadraticCurveTo(122, 58, 104 + Math.sin(t * 3) * 14, -8); c.lineWidth = 27; c.strokeStyle = INK; c.lineCap = 'round'; c.stroke(); c.lineWidth = 14; c.strokeStyle = '#e8963f'; c.stroke(); c.beginPath(); c.ellipse(6, 50, 68, 48, 0, 0, 7); fs(c, '#e8963f'); poly(c, [-66, -36, -62, -100, -18, -68], '#e8963f'); poly(c, [46, -36, 42, -100, -2, -68], '#e8963f'); dot(c, -10, -28, 58, '#e8963f', 7); dot(c, -30, -34, 8, INK); dot(c, 10, -34, 8, INK); dot(c, -10, -16, 6, '#c9506a'); c.beginPath(); c.arc(-19, -10, 9, .2, 2.9); c.arc(-1, -10, 9, .2, 2.9); c.lineWidth = 5; c.strokeStyle = INK; c.stroke(); },
};
export const drawProp = (c: C, n: string, x: number, y: number, s: number, t: number, rot = 0) => at(c, x, y, s, rot, () => P[n]?.(c, t));
export const PROP_NAMES = Object.keys(P);

/* ---------- people. Origin between the feet, about 640 px tall ---------- */
type Hand = [number, number, number, number]; // elbow, wrist
const POSE: Record<Stage['pose'], (t: number) => { l: Hand; r: Hand; lean?: number; bob?: number; walk?: number; head?: number }> = {
  stand: t => ({ l: [-112, -262, -104, -168], r: [112, -262, 104, -168], bob: Math.sin(t * 2.4) * 3 }),
  wave: t => ({ l: [-112, -262, -104, -168], r: [132, -350, 172 + Math.sin(t * 9) * 26, -478], bob: Math.sin(t * 2.4) * 3 }),
  walk: t => ({ l: [-112, -270, -104 + Math.sin(t * 7) * 52, -188], r: [112, -270, 104 - Math.sin(t * 7) * 52, -188], walk: t * 7, bob: Math.abs(Math.sin(t * 7)) * -12, lean: .03 }),
  run: t => ({ l: [-124, -290, -70 + Math.sin(t * 13) * 80, -250], r: [124, -290, 70 - Math.sin(t * 13) * 80, -250], walk: t * 13, bob: Math.abs(Math.sin(t * 13)) * -24, lean: .11 }),
  think: t => ({ l: [-112, -262, -8, -236], r: [126, -276, 44, -424], bob: Math.sin(t * 2) * 3, head: -.07 }),
  cheer: t => ({ l: [-150, -400, -138, -520 + Math.sin(t * 10) * 14], r: [150, -400, 138, -520 + Math.sin(t * 10 + 1) * 14], bob: -Math.abs(Math.sin(t * 6)) * 26 }),
  sad: t => ({ l: [-96, -250, -84, -152], r: [96, -250, 84, -152], bob: 9 + Math.sin(t * 1.6) * 3, head: .12 }),
  shrug: t => ({ l: [-138, -276, -196, -350 + Math.sin(t * 3) * 7], r: [138, -276, 196, -350 + Math.sin(t * 3) * 7], bob: Math.sin(t * 3) * -5, head: Math.sin(t * 1.5) * .06 }),
  point: t => ({ l: [-112, -262, -104, -168], r: [148, -330, 246 + Math.sin(t * 6) * 8, -376], bob: Math.sin(t * 2.4) * 3 }),
  hold: t => ({ l: [-126, -270, -20, -262], r: [134, -286, 178, -346], bob: Math.sin(t * 2.4) * 3 }),
};
function face(c: C, a: Actor, mood: Stage['mood'], t: number, talk: boolean) {
  const skin = SKIN[a.skin], hair = HAIR[a.hairColor], blink = (t + .7) % 3.1 < .13;
  if (a.hair === 'bun') dot(c, 0, -116, 42, hair, 7);
  if (a.hair !== 'long' && a.hat !== 'scarf') for (const s of [-1, 1]) dot(c, s * 92, 10, 19, skin, 7);
  box(c, -92, -92, 184, 188, 90, skin, 8);
  c.save(); c.globalAlpha = .55; dot(c, -56, 34, 17, '#ee8f6d'); dot(c, 56, 34, 17, '#ee8f6d'); c.restore();
  c.strokeStyle = INK; c.lineCap = 'round';
  for (const s of [-1, 1]) { const x = s * 34; if (blink) { c.lineWidth = 7; c.beginPath(); c.moveTo(x - 11, 4); c.lineTo(x + 11, 4); c.stroke(); } else { dot(c, x, 2, mood === 'surprised' ? 13 : 10, INK); dot(c, x + 3, -1, 3.4, '#fff'); }
    c.lineWidth = 8; c.beginPath(); const b = { happy: [-28, -30], neutral: [-28, -28], sad: [-24, -36], surprised: [-42, -42], angry: [-34, -20] }[mood]; c.moveTo(x + s * 15, b[0]); c.lineTo(x - s * 13, b[1]); c.stroke(); }
  if (talk && mood !== 'surprised') { const o = 6 + Math.abs(Math.sin(t * 13)) * 13; c.beginPath(); c.ellipse(0, 50, 20, o, 0, 0, 7); fs(c, '#7b2720', 6); }
  else { c.lineWidth = 9; c.beginPath(); if (mood === 'happy') c.arc(0, 32, 32, .35, Math.PI - .35); else if (mood === 'sad' || mood === 'angry') c.arc(0, 80, 28, Math.PI + .5, -.5); else if (mood === 'surprised') { c.ellipse(0, 54, 16, 21, 0, 0, 7); c.fillStyle = '#7b2720'; c.fill(); } else { c.moveTo(-20, 52); c.lineTo(20, 52); } c.stroke(); }
  if (a.beard) { c.beginPath(); c.moveTo(-90, 18); c.quadraticCurveTo(-86, 108, 0, 108); c.quadraticCurveTo(86, 108, 90, 18); c.quadraticCurveTo(62, 78, 34, 76); c.quadraticCurveTo(0, 84, -34, 76); c.quadraticCurveTo(-62, 78, -90, 18); c.closePath(); fs(c, hair, 6); }
  const cap = () => { c.beginPath(); c.moveTo(-98, -8); c.bezierCurveTo(-108, -122, 108, -122, 98, -8); };
  if (a.hair === 'short' || a.hair === 'bun') { cap(); c.quadraticCurveTo(66, -54, 22, -46); c.quadraticCurveTo(-46, -40, -98, -8); c.closePath(); fs(c, hair, 7); }
  if (a.hair === 'long') { cap(); c.quadraticCurveTo(78, -56, 0, -58); c.quadraticCurveTo(-78, -56, -98, -8); c.closePath(); fs(c, hair, 7); }
  if (a.hair === 'curly') { const q = [[-88, -22], [-78, -64], [-44, -96], [0, -106], [44, -96], [78, -64], [88, -22]]; for (const [x, y] of q) dot(c, x, y, 33, hair, 12); for (const [x, y] of [...q, [-34, -70], [0, -74], [34, -70]]) dot(c, x, y, 31, hair); }
  if (a.hat === 'cap') { cap(); c.lineTo(-98, -20); c.closePath(); fs(c, SHIRT[a.hatColor], 7); box(c, 8, -38, 138, 25, 12, SHIRT[a.hatColor]); }
  if (a.hat === 'beanie') { cap(); c.closePath(); fs(c, SHIRT[a.hatColor], 7); box(c, -104, -42, 208, 40, 18, SHIRT[a.hatColor]); dot(c, 0, -106, 21, CREAM, 6); }
  if (a.hat === 'scarf') { c.beginPath(); c.arc(0, 4, 116, 0, 7); c.moveTo(74, 14); c.ellipse(0, 16, 76, 90, 0, 0, Math.PI * 2, true); c.fillStyle = SHIRT[a.hatColor]; c.fill('evenodd'); c.beginPath(); c.arc(0, 4, 116, 0, 7); fs(c, null, 7); c.beginPath(); c.ellipse(0, 16, 76, 90, 0, 0, 7); fs(c, null, 6); }
  if (a.glasses) { for (const s of [-1, 1]) { c.beginPath(); c.arc(s * 36, 4, 29, 0, 7); fs(c, '#ffffff30', 7); } c.beginPath(); c.moveTo(-7, 0); c.lineTo(7, 0); c.stroke(); }
}
export function person(c: C, a: Actor, o: { pose: Stage['pose']; mood: Stage['mood']; prop?: string; t: number; talk?: boolean }) {
  const p = POSE[o.pose](o.t), skin = SKIN[a.skin], shirt = SHIRT[a.shirt], bob = p.bob ?? 0, w = p.walk;
  c.save(); c.globalAlpha = .28; c.beginPath(); c.ellipse(0, 6, 138, 20, 0, 0, 7); c.fillStyle = '#000'; c.fill(); c.restore();
  const inHand = ['hold', 'stand', 'walk', 'run'].includes(o.pose); // otherwise the thing stands beside, so it never covers the face
  if (o.prop && o.prop !== 'suitcase' && !inHand) drawProp(c, o.prop, 212, -96, .92, o.t);
  if (o.prop === 'suitcase' && o.pose !== 'hold') drawProp(c, 'suitcase', -146, -98, 1.05, o.t);
  for (const s of [-1, 1]) { const k = w === undefined ? 0 : Math.sin(w + (s > 0 ? Math.PI : 0)), f = k * 46, lift = w === undefined ? 0 : Math.max(0, Math.cos(w + (s > 0 ? Math.PI : 0))) * 30; limb(c, [s * 34, -168, s * 34 + f * .5, -92, s * 36 + f, -26 - lift], 46, '#44397a'); box(c, s * 36 + f - 34, -28 - lift, 78, 32, 15, '#2d2547', 6); }
  c.save(); c.translate(0, bob); c.rotate(p.lean ?? 0);
  const hand = (h: Hand, s: number) => { limb(c, [s * 80, -352, h[0], h[1], h[2], h[3]], 38, skin); c.save(); c.beginPath(); c.moveTo(s * 80, -352); c.lineTo(s * 80 + (h[0] - s * 80) * .62, -352 + (h[1] + 352) * .62); c.lineWidth = 60; c.strokeStyle = INK; c.lineCap = 'butt'; c.stroke(); c.lineWidth = 46; c.strokeStyle = shirt; c.stroke(); c.restore(); };
  if (a.hair === 'long') { c.save(); c.translate(0, -486); c.rotate(p.head ?? 0); box(c, -108, -74, 216, 206, 74, HAIR[a.hairColor]); c.restore(); }
  hand(p.l, -1); const front = ['think', 'hold'].includes(o.pose); if (!front) hand(p.r, 1);
  c.beginPath(); c.moveTo(-86, -368); c.quadraticCurveTo(-82, -402, -44, -402); c.lineTo(44, -402); c.quadraticCurveTo(82, -402, 86, -368); c.lineTo(78, -156); c.quadraticCurveTo(78, -146, 66, -146); c.lineTo(-66, -146); c.quadraticCurveTo(-78, -146, -78, -156); c.closePath(); fs(c, shirt, 8);
  c.save(); c.globalAlpha = .13; c.beginPath(); c.moveTo(34, -398); c.lineTo(82, -372); c.lineTo(74, -150); c.lineTo(44, -150); c.closePath(); c.fillStyle = '#000'; c.fill(); c.restore();
  if (front) hand(p.r, 1); if (o.pose === 'think') limb(c, [-86, -300, -60, -240, 10, -236], 38, skin);
  c.save(); c.translate(0, -486); c.rotate(p.head ?? 0); face(c, a, o.mood, o.t, !!o.talk); c.restore();
  if (o.prop && inHand && (o.prop !== 'suitcase' || o.pose === 'hold')) drawProp(c, o.prop, p.r[2] + 14, p.r[3] - (o.pose === 'hold' ? 40 : 4), o.pose === 'hold' ? .92 : .62, o.t);
  c.restore();
}

/* ---------- places. Horizon at y, ground to the bottom ---------- */
const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5; return x - Math.floor(x); };
const shade = (hex: string, k: number) => { const n = parseInt(hex.slice(1), 16), f = (v: number) => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)); return `rgb(${f(n >> 16)},${f(n >> 8 & 255)},${f(n & 255)})`; };
function place(c: C, s: Stage, t: number, H = 1010) {
  const [light, mid, , ground] = PAL[s.bg], far = shade(mid, .12), near = shade(mid, -.14), W = 1080, drift = t * 7;
  const earth = () => { const g = c.createLinearGradient(0, H, 0, 1920); g.addColorStop(0, shade(ground, .1)); g.addColorStop(1, shade(ground, -.5)); c.fillStyle = g; c.fillRect(0, H, W, 1920 - H); c.fillStyle = shade(ground, .3); c.fillRect(0, H, W, 6); };
  const hills = (n: number, h: number, f: string, k: number, snow: boolean) => { for (let i = -1; i <= n; i++) { const x = (i + .5) * W / n - drift * k + rnd(i + n) * 90, hh = h * (.65 + rnd(i * 3 + n) * .5), w = W / n * .95; poly(c, [x - w, H + 4, x, H - hh, x + w, H + 4], f, 0); if (snow) poly(c, [x - w * .22, H - hh * .78, x, H - hh, x + w * .22, H - hh * .78, x + w * .08, H - hh * .7, x - w * .06, H - hh * .74], CREAM, 0); } };
  const tree = (x: number, k: number) => { box(c, x - 11 * k, H - 90 * k, 22 * k, 94 * k, 4, '#6b3d1f', 5); dot(c, x, H - 150 * k, 74 * k, '#4d8a44', 6); dot(c, x - 22 * k, H - 172 * k, 20 * k, '#67a559'); };
  const cloud = (x: number, y: number, k: number) => { c.save(); c.globalAlpha = .5; for (const [a, b, r] of [[-60, 8, 38], [0, -14, 54], [62, 6, 40]]) dot(c, x + a * k, y + b * k, r * k, shade(light, .45)); c.restore(); };
  switch (s.place) {
    case 'mountains': cloud(260 + drift, 640, 1); hills(4, 330, far, 1, true); hills(5, 180, near, 2, false); earth(); break;
    case 'steppe': { dot(c, 800, 690, 92, shade(light, .5)); hills(3, 120, far, 1, false); earth(); for (let i = 0; i < 15; i++) { const x = rnd(i) * W, y = H + 40 + rnd(i + 40) * 330; c.beginPath(); for (const a of [-14, 0, 14]) { c.moveTo(x, y); c.quadraticCurveTo(x + a / 2, y - 24, x + a + Math.sin(t * 2 + i) * 5, y - 44); } c.lineWidth = 6; c.strokeStyle = shade(ground, .32); c.lineCap = 'round'; c.stroke(); } break; }
    case 'city': case 'night': { if (s.place === 'night') { for (let i = 0; i < 34; i++) { c.globalAlpha = .35 + .5 * Math.abs(Math.sin(t * 1.5 + i)); dot(c, rnd(i) * W, 330 + rnd(i + 9) * 400, 3 + rnd(i + 5) * 3, CREAM); } c.globalAlpha = 1; dot(c, 850, 520, 66, CREAM); dot(c, 824, 504, 60, mid); }
      for (const [n, f, k, hh] of [[8, far, 1, 380], [6, near, 2, 290]] as const) for (let i = -1; i <= n; i++) { const w = W / n * .86, x = i * W / n - drift * k * .4 + 20, h = hh * (.5 + rnd(i * 7 + n) * .6); c.fillStyle = f; c.fillRect(x, H - h, w, h + 4); if (n === 6) for (let a = 0; a < 3; a++) for (let b = 0; b < Math.floor(h / 58) - 1; b++) { c.fillStyle = rnd(i * 31 + a * 7 + b * 13) > .45 ? SUN + 'cc' : shade(mid, -.35); c.fillRect(x + w * .16 + a * w * .27, H - h + 26 + b * 58, w * .15, 30); } } earth(); break; }
    case 'street': { for (let i = 0; i < 3; i++) { const x = i * 372 - 20, h = 330 + rnd(i + 3) * 90; c.fillStyle = [far, near, shade(mid, .2)][i]; c.fillRect(x, H - h, 356, h + 4); for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) box(c, x + 38 + a * 104, H - h + 40 + b * 92, 62, 62, 6, '#ffe3a3', 5); for (let a = 0; a < 6; a++) { c.fillStyle = a % 2 ? CREAM : [RED, TEAL, BLUE][i]; c.fillRect(x + 24 + a * 52, H - 126, 52, 40); } box(c, x + 44, H - 80, 268, 84, 4, '#a7d8f5', 5); } earth(); c.fillStyle = shade(ground, -.4); c.fillRect(0, H + 240, W, 300); for (let i = -1; i < 6; i++) { c.fillStyle = SUN; c.fillRect(i * 230 - (t * 30) % 230, H + 384, 120, 13); } break; }
    case 'room': case 'office': { c.fillStyle = shade(mid, .06); c.fillRect(-40, -40, W + 80, H + 40); box(c, 640, 470, 300, 330, 10, '#a9daf6', 9); c.fillStyle = CREAM; c.fillRect(784, 474, 10, 322); c.fillRect(644, 630, 292, 10); cloud(740 + (t * 9) % 90, 570, .5); if (s.place === 'office') { for (let i = 0; i < 3; i++) box(c, 100 + i * 128, 500, 100, 74, 5, [SUN, CREAM, '#f29aa6'][i], 5); box(c, 100, 610, 356, 128, 8, CREAM, 6); c.beginPath(); c.moveTo(130, 710); c.lineTo(220, 668); c.lineTo(310, 690); c.lineTo(426, 636); c.lineWidth = 9; c.strokeStyle = RED; c.stroke(); } else { box(c, 110, 520, 200, 156, 8, CREAM, 8); poly(c, [122, 664, 190, 580, 236, 628, 262, 604, 298, 664], TEAL, 0); box(c, 380, 720, 150, 16, 4, '#8a4a25', 5); for (let i = 0; i < 4; i++) box(c, 394 + i * 30, 640 + rnd(i) * 18, 25, 80 - rnd(i) * 18, 3, [RED, BLUE, SUN, TEAL][i], 4); } earth(); c.fillStyle = shade(ground, -.18); c.beginPath(); c.ellipse(540, H + 250, 440, 66, 0, 0, 7); c.fill(); break; }
    case 'airport': { c.fillStyle = shade(light, .28); c.fillRect(0, 520, W, H - 520); drawProp(c, 'plane', 240 + t * 46, 700 - t * 9, 1.25, t); c.fillStyle = near; for (let i = 0; i < 5; i++) c.fillRect(i * 262 - 14, 500, 26, H - 500); c.fillRect(0, 490, W, 34); earth(); break; }
    case 'park': case 'forest': { cloud(300 + drift, 600, 1.1); cloud(800 + drift * .7, 690, .7); hills(3, 150, far, 1, false); for (const [x, k] of s.place === 'park' ? [[120, 1.5], [960, 1.7], [820, 1]] : [[70, 1.8], [250, 1.3], [420, 1], [700, 1.1], [860, 1.6], [1030, 1.9]]) tree(x, k); earth(); break; }
    case 'beach': { dot(c, 790, 660, 104, SUN); c.fillStyle = '#3d9cc4'; c.fillRect(0, H - 150, W, 154); for (let i = 0; i < 3; i++) { c.beginPath(); for (let x = 0; x <= W; x += 40) c.lineTo(x, H - 118 + i * 42 + Math.sin(x / 60 + t * 2 + i) * 7); c.lineWidth = 6; c.strokeStyle = '#a7dff2'; c.stroke(); } earth(); break; }
    case 'building': { const n = s.sign || ''; cloud(240 + drift, 480, 1); poly(c, [170, 640, 540, 450, 910, 640], CREAM, 9); c.fillStyle = shade(mid, -.35); c.fillRect(214, 640, 652, H - 640); for (let i = 0; i < 5; i++) box(c, 226 + i * 143, 656, 56, H - 690, 6, CREAM, 7); box(c, 180, H - 38, 720, 42, 4, CREAM, 8); if (n) block(c, n.toUpperCase(), 540, 592, 380, 1, 62, INK); earth(); break; }
    case 'shop': { c.fillStyle = shade(mid, .1); c.fillRect(-40, -40, W + 80, H + 40); for (let r = 0; r < 3; r++) { for (let i = 0; i < 8; i++) { const k = r * 9 + i; box(c, 66 + i * 122, 470 + r * 168 + rnd(k) * 28, 78, 104 - rnd(k) * 28, rnd(k + 3) > .5 ? 30 : 8, [RED, SUN, TEAL, BLUE, '#d56aa0', CREAM][Math.floor(rnd(k + 8) * 6)], 5); } c.fillStyle = '#6b3d1f'; c.fillRect(30, 574 + r * 168, 1020, 18); } earth(); break; }
    default: break;
  }
}

/* ---------- scene kinds ---------- */
const ART = { top: 372, bottom: 1290 };
type Ctx = { c: C; s: Stage; cast: Actor[]; t: number; T: number; words: Word[] };
const actor = (x: Ctx, id = x.s.actor) => x.cast.find(a => a.id === id) ?? x.cast[0];
const stepTimes = (x: Ctx, items: string[], from = .25) => { const last = x.words.at(-1)?.e ?? x.T; let prev = from - .3; return items.map((s, i) => prev = Math.min(x.T - .35, Math.max(prev + .3, cue(x.words, s, from + (last - from) * i / Math.max(1, items.length))))); };
const say = (x: Ctx) => x.s.speaks && x.words.some(w => x.t >= w.s && x.t < w.e);

const KIND: Record<Stage['kind'], (x: Ctx) => void> = {
  hero(x) {
    const { c, s, t, T } = x, ground = s.place !== 'none', two = !!s.actor2, k = two ? 1 : 1.18, feet = ground ? 1262 : 1250, moving = s.pose === 'walk' || s.pose === 'run', enter = out(t / .5);
    const xx = moving ? 300 + 420 * clamp(t / T) : two ? 330 : 520;
    at(c, xx - (1 - enter) * 260, feet, k, 0, () => person(c, actor(x), { pose: s.pose, mood: s.mood, prop: s.prop, t, talk: say(x) }));
    if (two) at(c, 748 + (1 - out((t - .15) / .5)) * 300, feet, k, 0, () => { c.scale(-1, 1); person(c, actor(x, s.actor2), { pose: s.pose2, mood: s.mood2, t: t + .8 }); });
  },
  object(x) {
    const { c, s, t } = x, n = s.items.length ? 720 : 800, k = pop(t, .08, .5) * 2.5;
    const g = c.createRadialGradient(540, n, 40, 540, n, 420); g.addColorStop(0, shade(PAL[s.bg][0], .3)); g.addColorStop(1, 'rgba(0,0,0,0)'); c.save(); c.globalAlpha = .5; c.fillStyle = g; c.fillRect(80, n - 430, 920, 860); c.restore();
    drawProp(c, s.prop || 'star', 540, n + Math.sin(t * 2) * 12, k, t, Math.sin(t * 1.5) * .04);
    s.items.slice(0, 2).forEach((w, i) => pill(c, w, 540, 1080 + i * 108, pop(t, stepTimes(x, s.items)[i]), i ? SUN : CREAM, INK, 48));
  },
  number(x) {
    const { c, s, t, T } = x, m = /\d[\d\s.,]*/.exec(s.value), raw = m ? m[0].trim() : '', dec = /[.,](\d{1,2})$/.exec(raw.replace(/\s/g, ''))?.[1].length ?? 0, num = m ? Number(raw.replace(/\s/g, '').replace(',', '.')) : NaN;
    const t0 = Math.min(cue(x.words, raw.split(/\s/)[0] ?? '', .3), T * .4), k = out((t - t0) / Math.min(1.1, T * .35));
    if (s.prop) drawProp(c, s.prop, 540, 640, pop(t, .05) * 1.7, t);
    const show = Number.isFinite(num) ? s.value.replace(raw, (num * k).toFixed(dec).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ')) : s.value, size = fit(c, s.value, 900, 1, 190, 70).size, y = s.prop ? 930 : 820;
    at(c, 540, y, pop(t, Math.max(0, t0 - .1), .35) * (k >= 1 ? 1 + .05 * Math.exp(-(t - t0 - 1) * 5) * Math.sin((t - t0) * 18) : 1), 0, () => { c.save(); c.shadowColor = '#0009'; c.shadowOffsetY = 11; text(c, show, 0, 0, size, SUN); c.restore(); });
    s.items.slice(0, 2).forEach((w, i) => pill(c, w, 540, y + 168 + i * 104, pop(t, stepTimes(x, s.items, t0 + .3)[i]), CREAM, INK, 46));
  },
  list(x) {
    const { c, s, t } = x, items = s.items.slice(0, 4), n = items.length, rowH = n > 3 ? 150 : 170, H = 150 + n * rowH + 30, Y = clamp((ART.top + ART.bottom - H) / 2, 390, 700), e = out(t / .4), times = stepTimes(x, items);
    c.save(); c.translate(0, (1 - e) * 120); c.globalAlpha = e; c.save(); c.shadowColor = '#0007'; c.shadowOffsetY = 16; c.shadowBlur = 24; box(c, 110, Y, 860, H, 36, CREAM, 0); c.restore(); rr(c, 110, Y, 860, H, 36); fs(c, null, 8);
    block(c, (s.title || 'Главное').toUpperCase(), 540, Y + 82, 740, 1, 58, INK); c.fillStyle = RED; c.fillRect(480, Y + 126, 120, 8);
    items.forEach((w, i) => { const k = pop(t, times[i], .4), y = Y + 156 + i * rowH; if (k <= 0) return; c.save(); c.translate((1 - out((t - times[i]) / .35)) * -90, 0); c.globalAlpha = clamp((t - times[i]) / .2); box(c, 146, y, 788, rowH - 22, 22, '#f3dcb8', 0); at(c, 214, y + (rowH - 22) / 2, k, 0, () => { dot(c, 0, 0, 38, s.numbered ? BLUE : TEAL, 6); if (s.numbered) text(c, String(i + 1), 0, 3, 42, '#fff'); else { c.beginPath(); c.moveTo(-16, 1); c.lineTo(-4, 14); c.lineTo(18, -12); c.lineWidth = 9; c.strokeStyle = '#fff'; c.lineCap = 'round'; c.stroke(); } }); block(c, w, 280, y + (rowH - 22) / 2 + 2, 620, 2, 46, INK, 'left'); c.restore(); });
    c.restore();
  },
  phone(x) {
    const { c, s, t } = x, e = pop(t, 0, .5), W = 520, H = 880;
    at(c, 540, 832 + Math.sin(t * 1.8) * 6, e, Math.sin(t * 1.2) * .012, () => {
      c.save(); c.shadowColor = '#0008'; c.shadowOffsetY = 20; c.shadowBlur = 30; box(c, -W / 2, -H / 2, W, H, 58, '#20202b', 0); c.restore(); c.save(); rr(c, -W / 2 + 18, -H / 2 + 18, W - 36, H - 36, 42); c.clip();
      c.save(); c.translate(-W / 2, -H / 2); c.scale(.5, .5); c.translate(0, -230); const day: Stage = { ...s, bg: s.bg === 'orange' ? 'amber' : 'orange' }; back(c, day); place(c, day, t, 1180); if (s.actor) at(c, 540, 1560, 1.12, 0, () => person(c, actor(x), { pose: s.pose, mood: s.mood, prop: s.prop, t, talk: say(x) })); else if (s.prop) drawProp(c, s.prop, 540, 1080, 2.6, t); c.restore(); c.restore();
      box(c, -70, -H / 2 + 32, 140, 28, 14, '#20202b', 0); if (Math.sin(t * 5) > -.4) dot(c, W / 2 - 62, -H / 2 + 78, 12, RED); });
  },
  chat(x) {
    const { c, s, t } = x, W = 800, X = 140, e = out(t / .4), items = s.items.slice(0, 4), times = stepTimes(x, items.map(i => i.replace(/^>/, '')), .3), laid = items.map(raw => { const me = raw.startsWith('>'), f = fit(c, raw.replace(/^>\s*/, ''), 520, 3, 44, 32), w = Math.max(...f.lines.map(l => width(c, l, f.size))) + 76; return { me, f, w, h: f.lines.length * f.size * 1.2 + 52 }; }), H = clamp(170 + laid.reduce((a, l) => a + l.h + 26, 0) + 30, 520, 900), Y = clamp((ART.top + ART.bottom - H) / 2, 385, 620);
    c.save(); c.translate(0, (1 - e) * 140); c.globalAlpha = e; c.save(); c.shadowColor = '#0008'; c.shadowOffsetY = 18; c.shadowBlur = 26; box(c, X, Y, W, H, 46, '#efe6d8', 0); c.restore(); c.save(); rr(c, X, Y, W, H, 46); c.clip(); c.fillStyle = TEAL; c.fillRect(X, Y, W, 130); c.restore(); rr(c, X, Y, W, H, 46); fs(c, null, 9);
    dot(c, X + 82, Y + 66, 38, CREAM, 6); text(c, (s.title || 'Ч').trim()[0].toUpperCase(), X + 82, Y + 69, 42, INK); const f = fit(c, s.title || 'Чат', 560, 1, 50); text(c, f.lines[0], X + 142, Y + 68, f.size, '#fff', 'left');
    let y = Y + 164; laid.forEach((l, i) => { const k = pop(t, times[i], .35); if (k > 0) at(c, l.me ? X + W - 34 : X + 34, y + l.h, k, 0, () => { box(c, l.me ? -l.w : 0, -l.h, l.w, l.h, 32, l.me ? '#bfe8c9' : '#fff', 0); l.f.lines.forEach((q, j) => text(c, q, (l.me ? -l.w : 0) + 38, -l.h + 26 + (j + .5) * l.f.size * 1.2, l.f.size, INK, 'left')); }); else if (t > times[i] - (i ? .5 : 1.6) && t > (i ? times[i - 1] : 0) + .3) for (let d = 0; d < 3; d++) dot(c, (l.me ? X + W - 120 : X + 62) + d * 28, y + 30 - Math.max(0, Math.sin(t * 10 - d)) * 9, 9, '#9b8f80'); y += l.h + 26; }); c.restore();
  },
  versus(x) {
    const { c, s, t } = x, [a = '', b = ''] = s.items, times = stepTimes(x, [a, b]);
    [[a, 290, RED, 'cross'], [b, 790, TEAL, 'check']].forEach(([w, X, f, icon], i) => at(c, X as number, 800, pop(t, i ? Math.max(times[1], .4) : .05, .45), 0, () => { c.save(); c.shadowColor = '#0007'; c.shadowOffsetY = 14; box(c, -220, -330, 440, 660, 40, CREAM, 0); c.restore(); rr(c, -220, -330, 440, 660, 40); fs(c, null, 8); drawProp(c, icon as string, 0, -330, .72, t); const pr = i ? s.prop2 : s.prop; if (pr) drawProp(c, pr, 0, -80, 1.45, t); block(c, w as string, 0, pr ? 190 : 0, 370, 4, 52, INK); c.fillStyle = f as string; rr(c, -150, 296, 300, 12, 6); c.fill(); }));
  },
  title(x) {
    const { c, s, t } = x, f = fit(c, (s.title || s.value).toUpperCase(), 900, 4, 128, 54), h = f.size * 1.1, y0 = 800 - (f.lines.length - 1) * h / 2;
    f.lines.forEach((l, i) => at(c, 540, y0 + i * h, pop(t, .06 + i * .13, .4), 0, () => { c.save(); c.shadowColor = '#000a'; c.shadowOffsetY = 11; text(c, l, 0, 0, f.size, i % 2 ? SUN : CREAM); c.restore(); }));
    if (s.prop) drawProp(c, s.prop, 540, y0 - h / 2 - 160, pop(t, .3) * 1.25, t);
  },
};

/* ---------- a whole frame ---------- */
function back(c: C, s: Pick<Stage, 'bg'>) {
  const [a, b, d] = PAL[s.bg], g = c.createRadialGradient(540, 620, 60, 540, 860, 1220); g.addColorStop(0, a); g.addColorStop(.5, b); g.addColorStop(1, d); c.fillStyle = g; c.fillRect(0, 0, 1080, 1920);
  c.fillStyle = '#ffffff0d'; for (let y = 20; y < 1920; y += 44) for (let x = 20; x < 1080; x += 44) c.fillRect(x, y, 4, 4);
}
export type Shot = { stage: Stage; cast: Actor[]; words: Word[]; seconds: number; index: number; count: number; before?: Stage['bg']; handle: string; captions?: boolean };
export function frame(c: C, o: Shot, t: number) {
  const { stage: s } = o, x: Ctx = { c, s, cast: o.cast, t, T: o.seconds, words: o.words };
  c.save(); const z = 1 + .035 * (t / o.seconds); c.translate(540, 900); c.scale(z, z); c.translate(-540, -900); // a slow push in keeps still moments alive
  back(c, s); if (s.kind === 'hero' || s.kind === 'object' && s.place !== 'none') place(c, s, t); KIND[s.kind](x); c.restore();
  // Labels take fixed slots around the art, so they cannot cover each other or the captions.
  const slots = s.kind === 'hero' ? (s.place === 'building' && s.sign ? [[280, 430], [800, 430]] : [[280, 478], [800, 478]]) : s.kind === 'phone' ? [[240, 520], [840, 1090]] : [[800, 350], [280, 1262]], lt = s.labels.slice(0, 2).map((l, i) => cue(o.words, l.word || l.text, o.seconds * (.25 + i * .3)));
  s.labels.slice(0, 2).forEach((l, i) => pill(c, l.text, slots[i][0], slots[i][1], pop(t, Math.min(lt[i], o.seconds - .4)), ...TONE[l.tone], 48, s.kind === 'hero' ? 400 : 560));
  if (s.title && ['hero', 'number', 'object', 'phone'].includes(s.kind)) at(c, 540, 366, s.kind === 'phone' ? 0 : pop(t, .05, .4), 0, () => { c.save(); c.shadowColor = '#000a'; c.shadowOffsetY = 8; block(c, s.title.toUpperCase(), 0, 0, 900, 1, 88, CREAM); c.restore(); });
  if (s.tag) { const f = fit(c, s.tag.toUpperCase(), 520, 1, 34), w = width(c, f.lines[0], f.size) + 56; rr(c, 60, 218, w, 62, 31); c.fillStyle = '#1b0f0be0'; c.fill(); c.lineWidth = 4; c.strokeStyle = SUN; c.stroke(); text(c, f.lines[0], 60 + w / 2, 251, f.size, SUN); }
  if (o.handle) { c.save(); c.globalAlpha = .75; text(c, o.handle, 1010, 250, 32, '#fff', 'right'); c.restore(); }
  if (o.captions !== false) captions(c, o, t);
  if (o.captions !== false) { const gap = 10, w = (1080 - 48 - gap * (o.count - 1)) / o.count; for (let i = 0; i < o.count; i++) { const X = 24 + i * (w + gap), k = i < o.index ? 1 : i > o.index ? 0 : t / o.seconds; rr(c, X, 22, w, 9, 5); c.fillStyle = '#ffffff45'; c.fill(); if (k) { rr(c, X, 22, w * k, 9, 5); c.fillStyle = SUN; c.fill(); } } }
  if (o.before && t < .3) { c.save(); c.beginPath(); const r = 1240 * out(t / .3); c.rect(0, 0, 1080, 1920); c.moveTo(540 + r, 860); c.arc(540, 860, r, 0, Math.PI * 2); c.closePath(); c.clip('evenodd'); back(c, { bg: o.before }); c.restore(); } // the new scene opens like a lens
}
/** Spoken words are white, the current one is yellow, the next ones are still dim. */
function captions(c: C, o: Shot, t: number) {
  const gs = groups(o.words); let gi = gs.findIndex((g, i) => t < (gs[i + 1]?.[0].s ?? Infinity)); if (gi < 0) return; const g = gs[gi], line = g.map(w => w.w).join(' '), size = fit(c, line, 900, 2, 84, 46).size;
  const rows: Word[][] = [[]]; for (const w of g) { const r = rows.at(-1)!; if (r.length && width(c, [...r, w].map(q => q.w).join(' '), size) > 900) rows.push([w]); else r.push(w); }
  const k = .9 + .1 * out((t - g[0].s) / .15); at(c, 540, 1392, k, 0, () => rows.forEach((r, ri) => { const s = r.map(w => w.w).join(' '); let X = -width(c, s, size) / 2; const y = (ri - (rows.length - 1) / 2) * size * 1.12; for (const w of r) { const on = t >= w.s && t < w.e, past = t >= w.s, ww = width(c, w.w + ' ', size); c.save(); c.font = `${size}px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.globalAlpha = past ? 1 : .5; c.lineWidth = size * .2; c.strokeStyle = '#160b08'; c.strokeText(w.w, X, y + 4); c.fillStyle = on ? SUN : '#fff'; c.fillText(w.w, X, y); c.restore(); X += ww; } }));
}

/** Moments when something appears: used for sounds. */
export function beats(o: Shot): { at: number; kind: 'pop' | 'tick' | 'whoosh' }[] {
  const x = { words: o.words, T: o.seconds } as Ctx, s = o.stage, b: ReturnType<typeof beats> = o.index ? [{ at: 0, kind: 'whoosh' }] : [];
  if (['list', 'chat', 'object', 'number', 'versus'].includes(s.kind)) stepTimes(x, s.items.map(i => i.replace(/^>/, '')), s.kind === 'chat' ? .3 : .25).forEach(at => b.push({ at, kind: s.kind === 'list' ? 'tick' : 'pop' }));
  s.labels.slice(0, 2).forEach((l, i) => b.push({ at: Math.min(cue(o.words, l.word || l.text, o.seconds * (.25 + i * .3)), o.seconds - .4), kind: 'pop' }));
  return b.sort((a, c) => a.at - c.at).filter((e, i, l) => !i || e.at - l[i - 1].at > .12);
}
export function newCanvas(w: number): { canvas: Canvas; c: C } { font(); const canvas = createCanvas(w, Math.round(w * 16 / 9)), c = canvas.getContext('2d'); c.scale(w / 1080, w / 1080); return { canvas, c }; }
/** One still, for thumbnails and the cover. */
export function still(o: Shot, w = 720): Buffer { const { canvas, c } = newCanvas(w); frame(c, { ...o, captions: false, before: undefined }, o.seconds * .86); return canvas.toBuffer('image/jpeg', 88); }

/** Cover: the first scene without labels, with a big title above the character. */
export function cover(o: Shot, title: string): Buffer {
  const { canvas, c } = newCanvas(1080), hero = ['hero', 'object', 'phone'].includes(o.stage.kind), stage: Stage = { ...o.stage, title: '', labels: [], items: hero ? [] : o.stage.items, kind: hero ? o.stage.kind : 'hero', tag: '' };
  frame(c, { ...o, stage, captions: false, before: undefined, count: 1, index: 0 }, o.seconds * .9);
  const f = fit(c, title.toUpperCase(), 940, 4, 118, 56), h = f.size * 1.1; f.lines.forEach((l, i) => { c.save(); c.shadowColor = '#000c'; c.shadowOffsetY = 12; text(c, l, 540, 420 + (i - (f.lines.length - 1) / 2) * h, f.size, i % 2 ? SUN : CREAM); c.restore(); });
  return canvas.toBuffer('image/jpeg', 92);
}

/** Cards with several items need time to be read, even when the line is short. */
export const minSeconds = (s?: Stage) => !s ? 1.2 : s.kind === 'chat' || s.kind === 'list' || s.kind === 'versus' ? 1.1 + .62 * s.items.length : 1.6;
