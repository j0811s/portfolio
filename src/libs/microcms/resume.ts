import { handleMicroCMSError } from './handleMicroCMSError';
import { historyClient } from './historyClient';

/**
 * 職務要約・強み・自己PR（オブジェクト形式の API `resume`）を取得する。
 * microCMS が 400 / 404 を返したら notFound()、それ以外は投げ直す。
 */
export const fetchResume = async (): Promise<Resume> => {
  try {
    return await historyClient.getObject<Resume>({ endpoint: 'resume' });
  } catch (error) {
    return handleMicroCMSError(error);
  }
};

/**
 * 職務経歴（リスト形式の API `careers`）をすべて取得する。
 * microCMS が 400 / 404 を返したら notFound()、それ以外は投げ直す。
 */
export const fetchCareerAll = async (): Promise<Career[]> => {
  try {
    return await historyClient.getAllContents<Career>({ endpoint: 'careers' });
  } catch (error) {
    return handleMicroCMSError(error);
  }
};
