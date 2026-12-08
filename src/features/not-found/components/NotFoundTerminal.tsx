import TerminalShell from '@/src/components/ui/TerminalShell';

// 404 であることと戻るリンクは、上にサーバーで描画した行（not-found.tsx）が受け持つ。端末はその続きとして使い方だけを出す
const GREETING = 'Try: \x1b[36mls\x1b[0m, \x1b[36mcat README.md\x1b[0m';

const FILES: Record<string, string> = {
  '/home/user/README.md':
    '# Portfolio\n\nWelcome! This page does not exist.\n\nAvailable scripts:\n  bash top.sh             Go to the top page\n  bash blog.sh            Go to the blog\n  bash search.sh <word>   Search the blog\n  bash resume.sh          Go to the resume\n  bash contact.sh         Go to the contact form\n  bash back.sh            Go back to the previous page\n',
  '/home/user/top.sh': '#!/bin/bash\necho "[OK] Redirecting To /"\necho WTERM_NAV:/\n',
  '/home/user/blog.sh': '#!/bin/bash\necho "[OK] Redirecting To /blog/"\necho WTERM_NAV:/blog/\n',
  '/home/user/search.sh':
    '#!/bin/bash\nif [ -z "$1" ]; then\n  echo "usage: bash search.sh <word>"\n  exit 1\nfi\necho "[OK] Searching Blog For: $*"\necho WTERM_NAV:/blog/?q=$*\n',
  '/home/user/resume.sh':
    '#!/bin/bash\necho "[OK] Redirecting To /resume/"\necho WTERM_NAV:/resume/\n',
  '/home/user/contact.sh':
    '#!/bin/bash\necho "[OK] Redirecting To /contact/"\necho WTERM_NAV:/contact/\n',
  '/home/user/back.sh': '#!/bin/bash\necho "[OK] Going Back"\necho WTERM_NAV:back\n',
};

export function NotFoundTerminal() {
  return (
    <TerminalShell
      greeting={GREETING}
      files={FILES}
      cwd="/home/user"
      prompt={(cwd) => `\x1b[90m${cwd}\x1b[0m \x1b[32m❯\x1b[0m `}
      env={{ TERM: 'xterm-256color', USER: 'guest' }}
    />
  );
}
