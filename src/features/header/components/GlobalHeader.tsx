'use client';

import styles from '@/src/features/header/styles/GlobalHeader.module.css';
import { Logo, DrawerOpenButton, DrawerCloseButton, DrawerMenu } from '@/src/features/header';
import { ThemeProvider, ThemeSwitch } from '@/src/features/theme';

export default function GlobalHeader() {
  return (
    // data-global-header: マスコットがこのヘッダーの裏に入らないよう高さを読む目印
    <header className={styles.header} data-global-header>
      <div className={styles.headerInner}>
        <DrawerOpenButton />
        <Logo />
        <DrawerMenu>
          <DrawerCloseButton />
        </DrawerMenu>
        <ThemeSwitch />
        <ThemeProvider />
      </div>
    </header>
  );
}
