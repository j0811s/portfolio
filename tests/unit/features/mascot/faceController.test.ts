import { describe, expect, it } from 'vitest';
import { FaceController } from '@/src/features/mascot/libs/faceController';

describe('FaceController', () => {
  it('いつもは目', () => {
    expect(new FaceController().current(0)).toBe('eyes');
  });
  it('クリックで 1.5 秒にっこり', () => {
    const f = new FaceController();
    f.request('click', 0);
    expect(f.current(1499)).toBe('smile');
    expect(f.current(1500)).toBe('eyes');
  });
  it('連打するとにっこりが延びる', () => {
    const f = new FaceController();
    f.request('click', 0);
    f.request('click', 1000);
    expect(f.current(2400)).toBe('smile');
  });
  it('優先度の低い要求は捨てる', () => {
    const f = new FaceController();
    f.request('theme', 0);
    f.request('click', 100);
    expect(f.current(200)).toBe('surprise');
    expect(f.current(1300)).toBe('eyes');
  });
  it('高い要求は置き換える', () => {
    const f = new FaceController();
    f.request('readEnd', 0);
    f.request('navStart', 100);
    expect(f.current(200)).toBe('loading');
  });
  it('移動が終わるとチェックを 0.8 秒', () => {
    const f = new FaceController();
    f.request('navStart', 0);
    f.request('navEnd', 500);
    expect(f.current(1299)).toBe('check');
    expect(f.current(1300)).toBe('eyes');
  });
  it('読み込み中は 10 秒で打ち切る', () => {
    const f = new FaceController();
    f.request('navStart', 0);
    expect(f.current(9999)).toBe('loading');
    expect(f.current(10000)).toBe('eyes');
  });
  it('読み込み中でなければ navEnd は何もしない', () => {
    const f = new FaceController();
    f.request('navEnd', 0);
    expect(f.current(1)).toBe('eyes');
  });
});
