export const OPEN_ANY_POST = 'open-post';

export const openPostOf = (postId: string) => `${OPEN_ANY_POST}-${postId}`;
