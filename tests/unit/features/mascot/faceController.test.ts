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
  it('チャットの返事を待つ読み込み中は、移動の終わり（navEnd）でチェックにしない', () => {
    const f = new FaceController();
    f.request('chatWait', 0);
    f.request('navEnd', 100);
    expect(f.current(200)).toBe('loading');
  });
});

describe('FaceController（チャット）', () => {
  it('返事を待つあいだは読み込み中で、タップ・テーマ・ハートでは変わらない', () => {
    const f = new FaceController();
    f.request('chatWait', 0);
    f.request('click', 100);
    f.request('theme', 200);
    f.request('readEnd', 300);
    expect(f.current(30_000)).toBe('loading');
  });
  it('返事が届くと読み込み中を終えて 1.5 秒にっこり', () => {
    const f = new FaceController();
    f.request('chatWait', 0);
    f.request('chatReply', 2000);
    expect(f.current(2000)).toBe('smile');
    expect(f.current(3499)).toBe('smile');
    expect(f.current(3500)).toBe('eyes');
  });
  it('返事を受け取れなかったら読み込み中を終えて 1.2 秒びっくり', () => {
    const f = new FaceController();
    f.request('chatWait', 0);
    f.request('chatError', 2000);
    expect(f.current(2000)).toBe('surprise');
    expect(f.current(3200)).toBe('eyes');
  });
  it('待っている途中でチャット欄を閉じたら、すぐいつもの目に戻る', () => {
    const f = new FaceController();
    f.request('chatWait', 0);
    f.request('chatCancel', 500);
    expect(f.current(500)).toBe('eyes');
  });
  it('ページの移動の読み込み中は、チャットの返事・エラー・取り消しで終わらせない', () => {
    const f = new FaceController();
    f.request('chatWait', 0);
    f.request('navStart', 100);
    for (const event of ['chatReply', 'chatError', 'chatCancel'] as const) {
      f.request(event, 200);
      expect(f.current(300)).toBe('loading');
    }
    f.request('navEnd', 400);
    expect(f.current(500)).toBe('check');
  });
  it('待っていないときの返事・エラー・取り消しは何もしない（ほかの表情も消さない）', () => {
    const f = new FaceController();
    f.request('chatReply', 0);
    expect(f.current(1)).toBe('eyes');
    f.request('theme', 10);
    f.request('chatCancel', 20);
    f.request('chatError', 30);
    expect(f.current(40)).toBe('surprise');
  });
  it('返事が届かないままなら、読み込み中は 60 秒で打ち切る', () => {
    const f = new FaceController();
    f.request('chatWait', 0);
    expect(f.current(59_999)).toBe('loading');
    expect(f.current(60_000)).toBe('eyes');
  });
});
