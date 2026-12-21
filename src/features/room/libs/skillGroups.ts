import type { RoomSkillGroup } from '@/src/features/room/types';

/** 本棚に並べる元（microCMS の skill のカテゴリーと、スキルの名前・隠すか） */
export type SkillGroupSource = {
  category: string;
  skills: readonly { name: string; hidden: boolean }[];
};

/**
 * スキルをカテゴリーごとの名前にする（本棚の吹き出し用）。隠したスキルは除き、スキルが残らないカテゴリーは出さない。
 * カテゴリーとスキルの並びは microCMS のまま
 */
export function groupSkills(sets: readonly SkillGroupSource[]): RoomSkillGroup[] {
  return sets
    .map((set) => ({
      category: set.category,
      names: set.skills.filter((skill) => !skill.hidden).map((skill) => skill.name),
    }))
    .filter((group) => group.names.length > 0);
}
