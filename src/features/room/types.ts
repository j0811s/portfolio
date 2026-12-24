export type RoomPost = { id: string; title: string };

export type RoomPanelKind = 'pc' | 'skills' | 'dream';

/** 本棚の吹き出しに出すスキル（カテゴリーごと。hidden のスキルと、スキルの無いカテゴリーは除く） */
export type RoomSkillGroup = { category: string; names: string[] };
