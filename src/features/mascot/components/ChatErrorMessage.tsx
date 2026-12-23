import Link from 'next/link';
import {
  type ChatErrorReason,
  chatErrorText,
} from '@/src/features/mascot/hooks/useMascotConversation';

/** 返事を受け取れなかった理由の案内。ログインの期限切れなら、今のページへ戻るログインページへのリンクを添える */
export function ChatErrorMessage({ error }: { error: ChatErrorReason }) {
  return (
    <>
      {chatErrorText(error)}
      {error.kind === 'unauthorized' && <Link href={error.loginHref}>ログインページへ</Link>}
    </>
  );
}
