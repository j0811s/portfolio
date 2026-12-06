// https://blog.microcms.io/microcms-next15-jamstack-blog/
import { handleMicroCMSError } from './handleMicroCMSError';
import { historyClient } from './historyClient';
import type { MicroCMSQueries } from 'microcms-js-sdk';

// 経歴をすべて取得
export const fetchSkillAll = async (endpoint: string = 'skill', queries?: MicroCMSQueries) => {
  let response: SkillSet[] | undefined;

  try {
    response = await historyClient.getAllContents<SkillSet>({
      endpoint,
      queries,
    });
  } catch (error) {
    handleMicroCMSError(error);
  }

  return response;
};
