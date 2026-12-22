import Link from 'next/link';
import type { ChatErrorReason } from '@/src/features/mascot/hooks/useMascotConversation';

const MESSAGES: Record<ChatErrorReason['kind'], string> = {
  unauthorized: 'ログイン状態を確認できませんでした。ログインし直してください。',
  tooMany: 'たくさんお話ししたから、少し休ませてね。ちょっと待ってから、また話しかけて！',
  unavailable: 'いまはお話しできないみたい。また今度話しかけてね。',
  failed: 'うまく話せなかったみたい。もう一度送ってみてね。',
};

/** 返事を受け取れなかった理由の案内。ログインの期限切れなら、今のページへ戻るログインページへのリンクを添える */
export function ChatErrorMessage({ error }: { error: ChatErrorReason }) {
  return (
    <>
      {MESSAGES[error.kind]}
      {error.kind === 'unauthorized' && <Link href={error.loginHref}>ログインページへ</Link>}
    </>
  );
}
