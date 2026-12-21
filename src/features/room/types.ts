/** パソコンの吹き出しに出す投稿（最新の 3 件） */
export type RoomPost = { id: string; title: string };

/** 本棚の吹き出しに出すスキル（カテゴリーごと。hidden のスキルと、スキルの無いカテゴリーは除く） */
export type RoomSkillGroup = { category: string; names: string[] };
