import { describe, expect, it } from 'vitest';
import { SITE_URL } from '@/src/constants/site';
import { blogPostToMarkdown } from '@/src/libs/markdown/blogPostToMarkdown';

const makePost = (overrides: Partial<Blog> = {}): Blog =>
  ({
    id: 'post-1',
    title: 'タイトル',
    content: '',
    publishedAt: '2026-01-01T16:00:00.000Z',
    updatedAt: '2026-01-03T03:00:00.000Z',
    category: [{ name: 'カテゴリA' }, { name: 'カテゴリB' }],
    tag: [{ name: 'タグA' }, { name: 'タグB' }],
    ...overrides,
  }) as unknown as Blog;

describe('blogPostToMarkdown', () => {
  it('メタ情報を先頭に出し、本文が空なら --- の後に何も出さない', () => {
    expect(blogPostToMarkdown(makePost())).toBe(
      [
        '# タイトル',
        '',
        '- 公開日: 2026-01-02',
        '- 更新日: 2026-01-03',
        '- カテゴリ: カテゴリA、カテゴリB',
        '- タグ: タグA、タグB',
        `- URL: ${SITE_URL}/blog/post-1/`,
        '',
        '---',
        '',
      ].join('\n'),
    );
  });

  it('公開日・カテゴリ・タグが無ければ行を出さない', () => {
    const md = blogPostToMarkdown(makePost({ publishedAt: undefined, category: [], tag: [] }));
    expect(md).not.toContain('公開日');
    expect(md).not.toContain('カテゴリ');
    expect(md).not.toContain('タグ');
    expect(md).toContain('- 更新日: 2026-01-03');
  });

  it('見出し・リンク・画像を変換し、末尾の改行は 1 つ', () => {
    const md = blogPostToMarkdown(
      makePost({
        content:
          '<h2 id="a">見出し</h2><p>本文<a href="https://example.com">リンク</a></p><img src="https://images.microcms-assets.io/x.png" alt="図">',
      }),
    );
    expect(md).toContain('---\n\n## 見出し');
    expect(md).toContain('[リンク](https://example.com)');
    expect(md).toContain('![図](https://images.microcms-assets.io/x.png)');
    expect(md.endsWith('\n')).toBe(true);
    expect(md.endsWith('\n\n')).toBe(false);
  });

  it('ファイル名付きコードブロックを言語付きフェンスにする', () => {
    const md = blogPostToMarkdown(
      makePost({
        content:
          '<div data-filename="app.ts"><pre><code>const a: number = 1;\nexport default a;</code></pre></div>',
      }),
    );
    expect(md).toMatch(
      /---\n\n`app\.ts`\n\n```\w+\nconst a: number = 1;\nexport default a;\n```\n$/,
    );
  });

  it('data-filename が無い・空ならファイル名の行を出さない', () => {
    for (const html of [
      '<div><pre><code>const a = 1;</code></pre></div>',
      '<div data-filename=""><pre><code>const a = 1;</code></pre></div>',
    ]) {
      const md = blogPostToMarkdown(makePost({ content: html }));
      expect(md).not.toMatch(/^`[^`]/m);
      expect(md).toMatch(/---\n\n```\w*\nconst a = 1;\n```\n$/);
    }
  });

  it('コードに ``` を含むときはフェンスを 1 つ長くする', () => {
    const md = blogPostToMarkdown(makePost({ content: '<pre><code>```\nfoo\n```</code></pre>' }));
    expect(md).toMatch(/\n````\w*\n```\nfoo\n```\n````\n$/);
  });

  it('pre の直下に code が無くても pre のテキストで作る', () => {
    const md = blogPostToMarkdown(makePost({ content: '<pre>plain text</pre>' }));
    expect(md).toContain('plain text');
    expect(md).toMatch(/```\w*\nplain text\n```\n$/);
  });

  describe('サイト内の相対パス', () => {
    const body = (content: string) => blogPostToMarkdown(makePost({ content })).split('---\n\n')[1];

    it('相対リンクを絶対 URL にする', () => {
      expect(body('<p><a href="/blog/x/">記事</a></p>')).toBe(`[記事](${SITE_URL}/blog/x/)\n`);
    });

    it('絶対 URL・ハッシュ・mailto はそのままにする', () => {
      expect(
        body(
          '<p><a href="https://example.com/a">a</a> <a href="#sec">b</a> <a href="mailto:a@example.com">c</a></p>',
        ),
      ).toBe('[a](https://example.com/a) [b](#sec) [c](mailto:a@example.com)\n');
    });

    it('相対パスの画像を絶対 URL にする', () => {
      expect(body('<p><img src="/img/a.png" alt="図"></p>')).toBe(`![図](${SITE_URL}/img/a.png)\n`);
    });
  });
});
