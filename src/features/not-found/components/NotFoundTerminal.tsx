import TerminalShell from '@/src/components/ui/TerminalShell';

/** 使えるスクリプト（README.md と、端末の最初の一覧で同じものを出す） */
const COMMANDS: [string, string][] = [
  ['bash top.sh', 'Go to the top page'],
  ['bash blog.sh', 'Go to the blog'],
  ['bash search.sh <word>', 'Search the blog'],
  ['bash resume.sh', 'Go to the resume'],
  ['bash contact.sh', 'Go to the contact form'],
  ['bash back.sh', 'Go back to the previous page'],
];

const commandLines = (color: boolean) =>
  COMMANDS.map(([command, description]) => {
    const padded = command.padEnd(24);
    return `  ${color ? `\x1b[36m${padded}\x1b[0m` : padded}${description}`;
  });

// 404 であることと戻るリンクは、上にサーバーで描画した行（not-found.tsx）が受け持つ。
// 端末はその続きとして、使えるコマンドの一覧を最初に出す（cat README.md まで打たなくても分かるように）
const GREETING = ['Available commands:', ...commandLines(true)].join('\r\n');

const FILES: Record<string, string> = {
  '/home/user/README.md': `# Portfolio\n\nWelcome! This page does not exist.\n\nAvailable scripts:\n${commandLines(false).join('\n')}\n`,
  '/home/user/top.sh': '#!/bin/bash\necho "[OK] Redirecting To /"\necho WTERM_NAV:/\n',
  '/home/user/blog.sh': '#!/bin/bash\necho "[OK] Redirecting To /blog/"\necho WTERM_NAV:/blog/\n',
  // 検索語は jq の @uri でエンコードしてから渡す（そのままだと + は空白に、# 以降はハッシュになる）
  '/home/user/search.sh':
    '#!/bin/bash\nif [ -z "$1" ]; then\n  echo "usage: bash search.sh <word>"\n  exit 1\nfi\necho "[OK] Searching Blog For: $*"\necho "WTERM_NAV:/blog/?q=$(jq -rn --arg q "$*" \'$q|@uri\')"\n',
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
