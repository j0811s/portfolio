import type { CSSProperties } from 'react';
import clsx from 'clsx';
import styles from '@/src/components/styles/ui/LoadingBoard.module.css';

const COLUMNS = 9;
const ROWS = 5;
const WAVE_SECONDS = 1.4;
const SECONDS_PER_TILE = 0.16;

const TILES = Array.from({ length: COLUMNS * ROWS }, (_, index) => {
  const column = index % COLUMNS;
  const row = Math.floor(index / COLUMNS);
  const distance = Math.hypot(column - (COLUMNS - 1) / 2, row - (ROWS - 1) / 2);

  return {
    key: `${column}-${row}`,
    style: {
      // 負の値にして、表示した瞬間から波が広がっている途中の姿で始める
      '--wave-delay': `${(distance * SECONDS_PER_TILE - WAVE_SECONDS).toFixed(2)}s`,
      '--wave-strength': (1 - distance / COLUMNS).toFixed(2),
    } as CSSProperties,
  };
});

type Props = {
  fullscreen?: boolean;
};

export default function LoadingBoard({ fullscreen = true }: Props) {
  return (
    <div
      className={clsx(styles.container, !fullscreen && styles.inline)}
      role="status"
      aria-label="読み込み中"
      data-loading-board
    >
      <div
        className={styles.board}
        style={{ '--columns': COLUMNS, '--wave-duration': `${WAVE_SECONDS}s` } as CSSProperties}
      >
        {TILES.map(({ key, style }) => (
          <span key={key} className={styles.tile} style={style} />
        ))}
      </div>
    </div>
  );
}
