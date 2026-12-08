import TerminalShell from '@/src/components/ui/TerminalShell';

// 404 であることと戻るリンクは、上にサーバーで描画した行（not-found.tsx）が受け持つ。端末はその続きとして使い方だけを出す
const GREETING = 'Try: \x1b[36mls\x1b[0m, \x1b[36mcat README.md\x1b[0m';

const FILES: Record<string, string> = {
  '/home/user/README.md':
    '# Portfolio\n\nWelcome! This page does not exist.\n\nAvailable scripts:\n  bash top.sh\n  bash blog.sh\n  bash contact.sh\n',
  '/home/user/top.sh': '#!/bin/bash\necho "[OK] Redirecting To /"\necho WTERM_NAV:/\n',
  '/home/user/blog.sh': '#!/bin/bash\necho "[OK] Redirecting To /blog/"\necho WTERM_NAV:/blog/\n',
  '/home/user/contact.sh':
    '#!/bin/bash\necho "[OK] Redirecting To /contact/"\necho WTERM_NAV:/contact/\n',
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
