import { describe, expect, it } from 'vitest';
import { footerLift } from '@/src/features/mascot/libs/footerLift';

describe('footerLift', () => {
  it('フッターが画面の下より下にあるときは持ち上げない', () => {
    expect(footerLift(900, 800, 1)).toBe(0);
    expect(footerLift(800, 800, 1)).toBe(0);
  });
  it('フッターが見えている高さだけ持ち上げる', () => {
    expect(footerLift(650, 800, 1)).toBe(150);
  });
  it('フッターが無いときは持ち上げない', () => {
    expect(footerLift(null, 800, 1)).toBe(0);
  });
  it('移動量を整数のデバイスピクセルにそろえる', () => {
    // 800 - 699.7 = 100.3 CSS px → dpr 2 で 200.6 → 201 デバイス px → 100.5 CSS px
    expect(footerLift(699.7, 800, 2)).toBe(100.5);
    // dpr 1.25: 100.3 × 1.25 = 125.375 → 125 → 100
    expect(footerLift(699.7, 800, 1.25)).toBe(100);
  });
});
