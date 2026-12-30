/** Turns lines of a script into animated scenes: asks the model, then repairs and polishes what it returned. */
import { askJson } from './providers/llm.ts';
import { BGS, directorSchema, EMPTY_STAGE, KINDS, LANGS, MOODS, PLACES, POSES, PROPS, stageSchema, type Actor, type DirectorOut, type Lang, type Stage } from './types.ts';

const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => list.includes(v as T) ? v as T : d;
const str = (v: unknown, n: number) => { const s = typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim() : ''; if (s.length <= n) return s; const cut = s.slice(0, n + 1); return cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).slice(0, n).trim(); };
const COLORS = ['teal', 'red', 'blue', 'yellow', 'grey', 'purple', 'green', 'white'] as const, IDS = ['a', 'b', 'c'] as const;

/** Whatever the model wrote, the result is a scene that can be drawn. */
export function cleanStage(raw: unknown): Stage {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, arr = (v: unknown) => Array.isArray(v) ? v : [];
  const s: Stage = {
    kind: pick(r.kind, KINDS, 'hero'), bg: pick(r.bg, BGS, 'rust'), place: pick(r.place, PLACES, 'none'), sign: str(r.sign, 16), tag: str(r.tag, 28), title: str(r.title, 40), value: str(r.value, 18),
    actor: pick(r.actor, ['', ...IDS], 'a'), pose: pick(r.pose, POSES, 'stand'), mood: pick(r.mood, MOODS, 'neutral'), speaks: r.speaks === true, actor2: pick(r.actor2, ['', ...IDS], ''), pose2: pick(r.pose2, POSES, 'stand'), mood2: pick(r.mood2, MOODS, 'neutral'),
    prop: pick(r.prop, ['', ...PROPS], ''), prop2: pick(r.prop2, ['', ...PROPS], ''), numbered: r.numbered === true,
    items: arr(r.items).map(x => str(x, 70)).filter(Boolean).slice(0, 4),
    labels: arr(r.labels).map(x => ({ text: str((x as Record<string, unknown>)?.text, 26), tone: pick((x as Record<string, unknown>)?.tone, ['good', 'bad', 'key', 'note'], 'note'), word: str((x as Record<string, unknown>)?.word, 30) })).filter(l => l.text).slice(0, 2),
  };
  // A scene without its content would be an empty card.
  const broken = s.kind === 'list' && s.items.length < 2 || s.kind === 'chat' && !s.items.length || s.kind === 'versus' && s.items.length !== 2 || s.kind === 'number' && !/\d/.test(s.value) || s.kind === 'title' && !s.title && !s.value || s.kind === 'object' && !s.prop;
  if (broken) s.kind = s.kind === 'object' || s.kind === 'list' && s.prop ? s.prop ? 'object' : 'hero' : 'hero';
  if (s.kind === 'hero') { s.actor ||= 'a'; if (s.place === 'none') s.place = 'steppe'; if (s.actor2 === s.actor) s.actor2 = ''; }
  if (s.kind === 'phone' && s.place === 'none') s.place = 'mountains';
  return s;
}
const cleanActor = (raw: unknown, i: number): Actor => { const r = (raw ?? {}) as Record<string, unknown>; return { id: IDS[i], name: str(r.name, 30), skin: pick(r.skin, ['light', 'tan', 'brown', 'dark'], 'light'), hair: pick(r.hair, ['short', 'long', 'bun', 'curly', 'bald'], 'short'), hairColor: pick(r.hairColor, ['black', 'brown', 'blond', 'red', 'grey'], 'brown'), shirt: pick(r.shirt, COLORS, COLORS[i]), hat: pick(r.hat, ['none', 'cap', 'beanie', 'scarf'], 'none'), hatColor: pick(r.hatColor, COLORS, 'blue'), beard: r.beard === true, glasses: r.glasses === true }; };
export function cleanBoard(raw: unknown): DirectorOut {
  const r = (raw ?? {}) as { cast?: unknown[]; scenes?: unknown[] }, from = (Array.isArray(r.cast) ? r.cast : []).slice(0, 3), cast = (from.length ? from : [{}]).map(cleanActor);
  const ids = new Map(from.map((a, i) => [(a as { id?: string })?.id, IDS[i]])), known = (x: Stage['actor']): Stage['actor'] => x && (ids.get(x) ?? (cast.some(a => a.id === x) ? x : cast[0].id));
  const scenes = (Array.isArray(r.scenes) ? r.scenes : []).map(cleanStage).map(s => ({ ...s, actor: known(s.actor), actor2: known(s.actor2) }));
  scenes.forEach((s, i) => { if (s.actor2 === s.actor) s.actor2 = ''; if (i && s.bg === scenes[i - 1].bg) s.bg = BGS[(BGS.indexOf(s.bg) + 1 + i % 3) % BGS.length]; });
  return { cast, scenes };
}

const GUIDE = `Ты режиссёр анимированных вертикальных видео: плоские персонажи с эмоциями, предметы, телефоны, переписки, списки и крупные цифры. Кадр должен показывать именно то, что звучит в реплике, а не общую тему.

kind, вид сцены:
- hero: персонаж в месте place. Поза pose и эмоция mood передают действие. Второй человек: actor2, pose2, mood2. Предмет в руках: prop с pose=hold.
- object: один крупный предмет prop. items: 0–2 коротких подписи под ним.
- number: крупное число value с единицей («200 000 ₸», «70%», «3 дня»). prop сверху, items: 1 подпись. Бери только числа из реплики.
- list: карточка с title и items по 2–4 коротких пункта. numbered=true, если важен порядок.
- phone: экран телефона, внутри место place и персонаж. Для съёмки, звонка, видео.
- chat: переписка. title: собеседник, items: 1–4 сообщения. Сообщение самого героя начинай со знака >.
- versus: сравнение «плохо и хорошо», ровно 2 items, prop для первого и prop2 для второго.
- title: крупный текст title до 5 слов. Для вопроса зрителю или главного вывода, prop сверху по желанию.

Правила:
- Чередуй виды: не больше двух hero подряд, в ролике от 5 сцен минимум три разных вида. Первая сцена яркая: hero, number или object.
- labels: до 2 плашек по 1–3 слова, которые усиливают смысл, а не повторяют реплику целиком. word: слово из реплики, на котором плашка появляется. tone: good, bad, key (главное), note.
- title: короткий заголовок до 3 слов, только если он добавляет смысл («День 1», «Через год»). В hero и phone чаще оставляй пустым.
- cast: 1–3 постоянных героя с id a, b, c. Внешность не меняется всё видео. Если в тексте есть примета («синяя кепка»), покажи её. Не изображай реальных людей.
- tag: маленькая метка в углу, обычно пустая. Если история придумана, ставь во все её сцены «Вымышленная история», а в рекламные «Реклама» (на языке ролика).
- place=building: здание с вывеской sign («Суд», «Банк», «ЦОН»).
- bg меняй от сцены к сцене: rust и orange тепло, navy и slate тревога, plum напряжение, teal и forest спокойствие, violet технологии.
- list и chat держи короткими: пункт до 5 слов, иначе зритель не успеет прочитать.
- Все тексты в кадре на языке ролика, без ошибок, без эмодзи и символов →✓.`;

export const direct = (o: { projectId: string; lines: string[]; lang: Lang; memory: string; topic: string }) => askJson({
  projectId: o.projectId, label: 'Раскадровка', schema: directorSchema, fix: cleanBoard, cap: 8000,
  system: `${GUIDE}\n\n${o.memory}`,
  user: `<topic>${o.topic}</topic>\nЯзык ролика: ${LANGS[o.lang]}. Реплики по порядку: ${JSON.stringify(o.lines)}\nВерни cast и ровно ${o.lines.length} scenes, по одной на реплику, в том же порядке.`,
  check: v => v.scenes.length !== o.lines.length ? `нужно ровно ${o.lines.length} сцен, а пришло ${v.scenes.length}` : o.lines.length >= 5 && new Set(v.scenes.map(s => s.kind)).size < 3 ? 'слишком однообразно: используй минимум три разных kind и заполни их поля' : null,
});
export const redirect = async (o: { projectId: string; lines: string[]; index: number; cast: Actor[]; now?: Stage; note: string; lang: Lang; memory: string }) => {
  const s = await askJson({ projectId: o.projectId, label: 'Новый кадр', schema: stageSchema, fix: cleanStage, cap: 1500, system: `${GUIDE}\n\n${o.memory}`,
    user: `Все реплики: ${JSON.stringify(o.lines)}\nГерои: ${JSON.stringify(o.cast)}\nЯзык: ${LANGS[o.lang]}. Переделай только сцену ${o.index + 1} к реплике ${JSON.stringify(o.lines[o.index])}.\nСейчас она такая: ${JSON.stringify(o.now ?? null)}\nПожелание автора: ${JSON.stringify(o.note || 'покажи по-другому: смени вид сцены или действие')}` });
  const ok = (x: Stage['actor']) => o.cast.some(a => a.id === x) ? x : '' as const; return { ...s, actor: ok(s.actor) || (s.actor && o.cast[0].id), actor2: ok(s.actor2) };
};
export const nextBg = (s: Stage): Stage => ({ ...EMPTY_STAGE, ...s, bg: BGS[(BGS.indexOf(s.bg) + 1) % BGS.length] });
