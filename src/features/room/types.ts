/** 吹き出しに出す投稿（パソコンは最新の 3 件、夢はそれより前の投稿） */
export type RoomPost = { id: string; title: string };

/** 吹き出しの種類。pc: パソコン（最新の投稿）、skills: 本棚（スキル）、dream: ベッドで見る夢（過去の投稿） */
export type RoomPanelKind = 'pc' | 'skills' | 'dream';

/** 本棚の吹き出しに出すスキル（カテゴリーごと。hidden のスキルと、スキルの無いカテゴリーは除く） */
export type RoomSkillGroup = { category: string; names: string[] };
