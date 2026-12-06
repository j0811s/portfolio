// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

const { fetchResume, fetchCareerAll, fetchSkillAll } = vi.hoisted(() => ({
  fetchResume: vi.fn(),
  fetchCareerAll: vi.fn(),
  fetchSkillAll: vi.fn(),
}));
vi.mock('@/src/libs/microcms/resume', () => ({ fetchResume, fetchCareerAll }));
vi.mock('@/src/libs/microcms/skill', () => ({ fetchSkillAll }));

import { GET, revalidate } from '@/src/app/(login)/resume/index.md/route';
import { markdownResponse } from '@/src/libs/markdown/markdownResponse';
import { resumeToMarkdown } from '@/src/libs/markdown/resumeToMarkdown';

const resume = { summary: '要約です' } as unknown as Resume;
const careers: Career[] = [];
const skillSets: Parameters<typeof resumeToMarkdown>[2] = [];

afterEach(() => {
  vi.clearAllMocks();
});

describe('markdownResponse', () => {
  it('text/markdown の Content-Type で本文をそのまま返す', async () => {
    const response = markdownResponse('# 見出し');
    expect(response.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
    expect(await response.text()).toBe('# 見出し');
  });
});

describe('GET /resume/index.md', () => {
  it('resumeToMarkdown の結果を text/markdown で返す', async () => {
    fetchResume.mockResolvedValue(resume);
    fetchCareerAll.mockResolvedValue(careers);
    fetchSkillAll.mockResolvedValue(skillSets);

    const response = await GET();

    expect(response.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
    expect(await response.text()).toBe(resumeToMarkdown(resume, careers, skillSets));
  });

  it('取得に失敗したらエラーを握りつぶさず投げる', async () => {
    fetchResume.mockRejectedValue(new Error('microCMS down'));
    fetchCareerAll.mockResolvedValue(careers);
    fetchSkillAll.mockResolvedValue(skillSets);

    await expect(GET()).rejects.toThrow('microCMS down');
  });

  it('1 時間ごとに再生成する', () => {
    expect(revalidate).toBe(3600);
  });
});
