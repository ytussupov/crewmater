import { randomUUID } from 'node:crypto';
import { Rejected } from './machine.ts';
import { mutateDoc, store } from './store.ts';

/** A standing instruction the agent follows in chat and while writing scripts. */
export type Skill = { id: string; name: string; about: string; text: string; on: boolean; own?: boolean };

export const READY_SKILLS: Skill[] = [
  { id: 'facts', on: true, name: 'Проверка фактов', about: 'Не называет сроки, суммы и правила без источника', text: 'Если тема о документах, законах, деньгах или здоровье, не называй сроки, суммы, пошлины, списки документов и названия сервисов, которых нет в задаче или в источнике. В чате перед таким видео попроси ссылку на официальный источник и передай её в create_video.' },
  { id: 'ads', on: true, name: 'Честная реклама', about: 'Рекламирует без обещаний, которых не было', text: 'Рекламу ставь одной репликой ближе к концу. Говори только то, что автор сам сообщил о продукте. Не обещай, что сервис сделает всё за зрителя, и не выдумывай скидки, отзывы и цифры.' },
  { id: 'hook', on: true, name: 'Сильное начало', about: 'Первая фраза сразу обещает пользу или загадку', text: 'Первая фраза называет конкретную ситуацию зрителя или неожиданный вывод. Без «привет», «знаете ли вы» и «в этом видео».' },
  { id: 'story', on: false, name: 'Рассказ', about: 'Строит видео как историю с поворотом', text: 'Строй сценарий как короткую историю: герой, проблема, поворот, вывод. Героя называй «он» или «она», без имён реальных людей.' },
  { id: 'steps', on: false, name: 'Пошаговая инструкция', about: 'Одна сцена, один шаг', text: 'Строй сценарий по шагам: в каждой реплике одно действие, которое зритель может повторить. Начинай реплику с глагола.' },
  { id: 'series', on: false, name: 'Серия', about: 'Связывает видео и предлагает продолжение', text: 'Делай видео частью серии: в последней реплике назови тему следующего видео. В чате после готового черновика предложи одну тему продолжения.' },
];

const ID = 'skills';
export const listSkills = async () => (await store().getDoc<Skill[]>(ID))?.data ?? READY_SKILLS;
export async function saveSkill(s: { name: string; text: string }): Promise<Skill> {
  const skill: Skill = { id: 'k' + randomUUID().slice(0, 7), name: s.name, about: '', text: s.text, on: true, own: true };
  await mutateDoc<Skill[]>(ID, READY_SKILLS, l => { if (l.filter(x => x.own).length >= 20) throw new Rejected('Больше 20 своих навыков нельзя'); return [...l, skill]; });
  return skill;
}
export async function editSkill(id: string, p: { on?: boolean; name?: string; text?: string }) {
  let hit = false;
  await mutateDoc<Skill[]>(ID, READY_SKILLS, l => { hit = l.some(s => s.id === id); return l.map(s => s.id === id ? { ...s, on: p.on ?? s.on, ...(s.own ? { name: p.name ?? s.name, text: p.text ?? s.text } : {}) } : s); });
  return hit;
}
export async function dropSkill(id: string) { let hit = false; await mutateDoc<Skill[]>(ID, READY_SKILLS, l => { hit = l.some(s => s.id === id && s.own); return l.filter(s => s.id !== id || !s.own); }); return hit; }
export const skillText = async () => (await listSkills()).filter(s => s.on).map(s => `- ${s.name}: ${s.text}`).join('\n') || 'нет';
