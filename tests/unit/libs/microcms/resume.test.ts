// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createMicroCMSError, createNotFoundError } from '../../helpers/microcms';

let resume: typeof import('@/src/libs/microcms/resume');
let historyClient: typeof import('@/src/libs/microcms/historyClient').historyClient;

beforeAll(async () => {
  // historyClient.ts は読み込み時に環境変数を確認するため、読み込む前に設定する
  vi.stubEnv('MICROCMS_HISTORY_SERVICE_DOMAIN', 'example');
  vi.stubEnv('MICROCMS_HISTORY_API_KEY', 'key');
  resume = await import('@/src/libs/microcms/resume');
  ({ historyClient } = await import('@/src/libs/microcms/historyClient'));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe('fetchResume', () => {
  it('resume エンドポイントのオブジェクトを返す', async () => {
    const data = { summary: '架空の要約', strengths: '架空の強み', selfPr: '架空の自己PR' };
    const getObject = vi.spyOn(historyClient, 'getObject').mockResolvedValue(data as never);

    await expect(resume.fetchResume()).resolves.toBe(data);
    expect(getObject).toHaveBeenCalledWith({ endpoint: 'resume' });
  });

  it('microCMS が 404 を返したら notFound() にする', async () => {
    const error = await createMicroCMSError({ status: 404 });
    vi.spyOn(historyClient, 'getObject').mockRejectedValue(error);

    await expect(resume.fetchResume()).rejects.toEqual(createNotFoundError());
  });

  it('microCMS が 500 を返したら投げ直す', async () => {
    const error = await createMicroCMSError({ status: 500 });
    vi.spyOn(historyClient, 'getObject').mockRejectedValue(error);

    await expect(resume.fetchResume()).rejects.toBe(error);
  });
});

describe('fetchCareerAll', () => {
  it('careers エンドポイントの全件を返す', async () => {
    const careers = [{ id: 'a', company: '架空株式会社' }];
    const getAllContents = vi
      .spyOn(historyClient, 'getAllContents')
      .mockResolvedValue(careers as never);

    await expect(resume.fetchCareerAll()).resolves.toBe(careers);
    expect(getAllContents).toHaveBeenCalledWith({ endpoint: 'careers' });
  });

  it('microCMS が 404 を返したら notFound() にする', async () => {
    const error = await createMicroCMSError({ status: 404 });
    vi.spyOn(historyClient, 'getAllContents').mockRejectedValue(error);

    await expect(resume.fetchCareerAll()).rejects.toEqual(createNotFoundError());
  });

  it('microCMS が 500 を返したら投げ直す', async () => {
    const error = await createMicroCMSError({ status: 500 });
    vi.spyOn(historyClient, 'getAllContents').mockRejectedValue(error);

    await expect(resume.fetchCareerAll()).rejects.toBe(error);
  });
});
