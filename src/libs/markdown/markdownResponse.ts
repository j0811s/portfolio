/** Markdown 本文を text/markdown のレスポンスとして返す */
export const markdownResponse = (markdown: string): Response =>
  new Response(markdown, { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
