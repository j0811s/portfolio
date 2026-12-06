import hljs from 'highlight.js';
import TurndownService from 'turndown';
import { SITE_URL } from '@/src/constants/site';

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * ISO 8601 の日時を Asia/Tokyo の `YYYY-MM-DD` に変換する。
 */
const formatDate = (iso: string): string => dateFormatter.format(new Date(iso));

/**
 * コードを囲むフェンスを作る。コード中の最長のバッククォートの連続より 1 つ長くする（最小 3 つ）。
 */
const createFence = (code: string): string => {
  const longest = Math.max(0, ...(code.match(/`+/g) ?? []).map((run) => run.length));
  return '`'.repeat(Math.max(3, longest + 1));
};

const turndown = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-',
});

/**
 * `<pre>` をフェンス付きコードブロックにする。
 * 親要素の `data-filename` があれば直前にファイル名の行を置き、言語は `highlight.js` の自動検出で決める
 * （検出できなければ言語なしのフェンスにする）。
 */
turndown.addRule('codeBlockWithFilename', {
  filter: 'pre',
  replacement: (_content, node) => {
    const code = (node.textContent ?? '').replace(/\n$/, '');
    const fileName = node.parentElement?.getAttribute('data-filename') ?? '';
    const language = hljs.highlightAuto(code).language ?? '';
    const fence = createFence(code);
    const fileNameLine = fileName ? `\`${fileName}\`\n\n` : '';
    return `\n\n${fileNameLine}${fence}${language}\n${code}\n${fence}\n\n`;
  },
});

/** `/` 始まり（`//` 始まりのプロトコル相対は除く）のパスか */
const isRootRelative = (value: string): boolean => value.startsWith('/') && !value.startsWith('//');

/** エージェントは相対パスを解決できないため、サイト内の相対リンクを絶対 URL にする */
turndown.addRule('absoluteLink', {
  filter: (node) => node.nodeName === 'A' && isRootRelative(node.getAttribute('href') ?? ''),
  replacement: (content, node) => {
    const href = new URL((node as HTMLElement).getAttribute('href') ?? '', SITE_URL).href;
    return `[${content}](${href})`;
  },
});

/** 画像の `src` も同様に絶対 URL にする */
turndown.addRule('absoluteImage', {
  filter: (node) => node.nodeName === 'IMG' && isRootRelative(node.getAttribute('src') ?? ''),
  replacement: (_content, node) => {
    const element = node as HTMLElement;
    const src = new URL(element.getAttribute('src') ?? '', SITE_URL).href;
    const alt = element.getAttribute('alt') ?? '';
    return `![${alt}](${src})`;
  },
});

/**
 * ブログ記事をエージェント向けの Markdown に変換する。
 * 先頭にタイトルとメタ情報（公開日・更新日・カテゴリ・タグ・URL）、`---` の後に本文を置く。
 * 日付は Asia/Tokyo の `YYYY-MM-DD`。出力は末尾の改行が 1 つになる。
 * サーバー側（Route Handler・Server Component）でのみ使う。
 */
export const blogPostToMarkdown = (post: Blog): string => {
  const meta: string[] = [];
  if (post.publishedAt) meta.push(`- 公開日: ${formatDate(post.publishedAt)}`);
  if (post.updatedAt) meta.push(`- 更新日: ${formatDate(post.updatedAt)}`);
  if (post.category.length > 0) {
    meta.push(`- カテゴリ: ${post.category.map((c) => c.name).join('、')}`);
  }
  if (post.tag.length > 0) meta.push(`- タグ: ${post.tag.map((t) => t.name).join('、')}`);
  meta.push(`- URL: ${SITE_URL}/blog/${post.id}/`);

  const head = `# ${post.title}\n\n${meta.join('\n')}\n\n---`;
  const body = post.content ? turndown.turndown(post.content).trim() : '';
  return body ? `${head}\n\n${body}\n` : `${head}\n`;
};
