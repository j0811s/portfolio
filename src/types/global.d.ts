import type { MicroCMSImage, MicroCMSDate, MicroCMSContentId } from 'microcms-js-sdk';

declare module '@wterm/react/css' {}
declare module '@wterm/dom/css' {}

declare global {
  // Page Props
  export type SitePageProps = {
    params: Promise<Record<string, string>>;
  };

  // パンクバンドのJSON LD
  export type BreadcrumbJsonLd = {
    taxonomies?: {
      slug?: string;
      id?: string;
      name?: string;
    };
    post?: {
      id?: string;
      title?: string;
    };
  };

  //投稿の型定義
  export type Blog = {
    endpoint: string;
    id: string;
    title: string;
    content: string;
    eyecatch?: MicroCMSImage;
    category: {
      id: string;
      createdAt: string;
      updatedAt: string;
      publishedAt: string;
      revisedAt: string;
      name: string;
      slug: string;
    }[];
    tag: {
      id: string;
      createdAt: string;
      updatedAt: string;
      publishedAt: string;
      revisedAt: string;
      name: string;
    }[];
    contents: unknown[];
    name: string;
    length: number;
    // 関連記事（複数コンテンツ参照 → blog）。フィールドを追加する前の記事にはキーが無く、未選択なら []。どちらも何も出さない
    // depth=1 で取得するため、関連記事の中の参照（category・tag・related）は { id } だけで、型にある name などは入っていない
    related?: BlogPost[];
  } & MicroCMSDate &
    MicroCMSImage;

  // カテゴリの型定義
  export type Category = {
    name: string;
  } & MicroCMSContentId &
    MicroCMSDate;

  // タグの型定義
  export type Tag = {
    name: string;
  } & MicroCMSContentId &
    MicroCMSDate;

  // 投稿記事の型定義
  export type BlogPost = {
    id: string;
    title: string;
    content: string;
    eyecatch?: MicroCMSImage;
    category: {
      id: string;
      createdAt: string;
      updatedAt: string;
      publishedAt: string;
      revisedAt: string;
      name: string;
      slug: string;
    }[];
    tag: {
      id: string;
      createdAt: string;
      updatedAt: string;
      publishedAt: string;
      revisedAt: string;
      name: string;
    }[];
  } & MicroCMSDate &
    MicroCMSImage;

  export type SkillInfo = {
    fieldId: string;
    name: string;
    logo: {
      url: string;
      height: number;
      width: number;
    };
    hidden: boolean;
  }[];

  export type SkillSet = {
    id: string;
    createdAt: string;
    updatedAt: string;
    publishedAt: string;
    revisedAt: string;
    category: string;
    skills: SkillInfo;
  };

  // 職務経歴の詳細（careers の繰り返しフィールド infomation）
  export type CareerInfo = {
    fieldId: 'infomation';
    project?: string;
    details?: string;
    url?: string;
    role?: string;
    member?: string;
    technologies?: string;
    achievements?: string;
  };

  // 職務経歴（リスト形式の API careers）
  export type Career = {
    id: string;
    company?: string;
    period?: string;
    info?: CareerInfo[];
  } & MicroCMSDate;

  // 職務要約・強み・自己PR（オブジェクト形式の API resume）
  export type Resume = {
    summary?: string;
    strengths?: string;
    selfPr?: string;
  } & MicroCMSDate;
}
