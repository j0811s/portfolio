import { expect, it } from 'vitest';
import { paletteFor } from '@/src/features/mascot/libs/palette';

it('テーマごとの色', () => {
  expect(paletteFor('light')).toEqual({
    body: '#c9ccd3',
    dark: '#3d3f47',
    screen: '#23252b',
    glow: '#ff8a1f',
  });
  expect(paletteFor('dark')).toEqual({
    body: '#b4b8c0',
    dark: '#5a5d66',
    screen: '#111214',
    glow: '#5fb8ec',
  });
});
