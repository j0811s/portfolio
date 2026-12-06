// https://blog.microcms.io/microcms-next15-jamstack-blog/
import { createClient } from 'microcms-js-sdk';

if (!process.env.MICROCMS_HISTORY_SERVICE_DOMAIN) {
  throw new Error('MICROCMS_HISTORY_SERVICE_DOMAIN is required');
}

if (!process.env.MICROCMS_HISTORY_API_KEY) {
  throw new Error('MICROCMS_HISTORY_API_KEY is required');
}

/** 経歴用 microCMS サービス（スキル・職務経歴・職務要約）の API 取得用クライアント */
export const historyClient = createClient({
  serviceDomain: process.env.MICROCMS_HISTORY_SERVICE_DOMAIN,
  apiKey: process.env.MICROCMS_HISTORY_API_KEY,
  retry: true,
});
