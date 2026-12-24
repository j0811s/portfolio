/** 記事のカードを押して記事を開く遷移の種類（<Link> の transitionTypes）。どの記事でも付け、index.css が使う */
export const OPEN_POST_TRANSITION = 'open-post';

/** 開いた記事のアイキャッチだけを動かすための、記事ごとの種類 */
export const openPostTransition = (postId: string) => `${OPEN_POST_TRANSITION}-${postId}`;
