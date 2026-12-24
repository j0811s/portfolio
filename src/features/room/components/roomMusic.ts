import { warnOnce } from '@/src/features/mascot/libs/warnOnce';
import { frequencyOf, type Note, TEMPO_BPM, TUNE, TUNE_BEATS } from '@/src/features/room/libs/tune';

const BEAT_S = 60 / TEMPO_BPM;
/** 音を予約する間隔と、先に予約しておく長さ */
const SCHEDULE_MS = 200;
const LOOKAHEAD_S = 0.6;
const VOLUME = 0.5;
const FADE_S = 0.25;
/** 鳴らし始めてから、本当に鳴っているかを確かめるまでの時間 */
const CHECK_MS = 1000;

const warnMusic = (error: unknown) => warnOnce('room-music', `音を鳴らせません: ${String(error)}`);

const VOICES: Record<Note['part'], { type: OscillatorType; gain: number }> = {
  bass: { type: 'triangle', gain: 0.16 },
  chord: { type: 'sine', gain: 0.05 },
  melody: { type: 'triangle', gain: 0.09 },
};

/**
 * レコードの曲を Web Audio で鳴らす（音のファイルは持たない）。
 * ブラウザは操作の処理の中でしか音を許さないことがあるので、押したときに unlock し、ナビが着いてから start する
 */
export class RoomMusic {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private timer: number | null = null;
  private check: number | undefined;
  /** 次に予約する音と、曲の頭の時刻（AudioContext の秒） */
  private next = 0;
  private origin = 0;

  /** クリック・キーの処理の中で呼ぶ */
  unlock(): void {
    try {
      this.ctx ??= new AudioContext();
      this.resume();
    } catch (error) {
      warnMusic(error);
    }
  }

  /** 鳴らし始める。鳴らせなければ onFail を呼ぶ */
  start(onFail: () => void): void {
    const { ctx } = this;
    if (!ctx) {
      onFail();
      return;
    }
    if (this.timer !== null) return;
    try {
      this.connect(ctx, onFail);
    } catch (error) {
      warnMusic(error);
      this.stop();
      onFail();
      return;
    }
    // 自動再生の制限では、resume が失敗せずに待ったままになることがある
    this.check = window.setTimeout(() => {
      if (ctx.state !== 'running' && document.visibilityState === 'visible') onFail();
    }, CHECK_MS);
  }

  private connect(ctx: AudioContext, onFail: () => void): void {
    const master = ctx.createGain();
    master.gain.value = VOLUME;
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 1800;
    master.connect(soft).connect(ctx.destination);
    this.master = master;
    this.next = 0;
    this.origin = ctx.currentTime + 0.1;
    this.schedule();
    this.timer = window.setInterval(() => {
      try {
        this.schedule();
      } catch (error) {
        warnMusic(error);
        this.stop();
        onFail();
      }
    }, SCHEDULE_MS);
  }

  stop(): void {
    window.clearTimeout(this.check);
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    const { ctx, master } = this;
    this.master = null;
    if (!ctx || !master) return;
    master.gain.setTargetAtTime(0, ctx.currentTime, FADE_S / 4);
    window.setTimeout(() => {
      master.disconnect();
      if (this.timer === null) this.ctx?.suspend().catch(warnMusic);
    }, FADE_S * 1000);
  }

  /** タブが隠れているあいだは止めておく */
  setHidden(hidden: boolean): void {
    if (hidden) this.ctx?.suspend().catch(warnMusic);
    else this.resume();
  }

  dispose(): void {
    this.stop();
    this.ctx?.close().catch(warnMusic);
    this.ctx = null;
  }

  private resume(): void {
    this.ctx?.resume().catch(warnMusic);
  }

  private schedule(): void {
    const { ctx, master } = this;
    if (!ctx || !master) return;
    for (;;) {
      const note = TUNE[this.next % TUNE.length];
      const round = Math.floor(this.next / TUNE.length);
      const at = this.origin + (round * TUNE_BEATS + note.at) * BEAT_S;
      if (at > ctx.currentTime + LOOKAHEAD_S) return;
      this.next++;
      this.play(ctx, master, note, Math.max(at, ctx.currentTime));
    }
  }

  private play(ctx: AudioContext, master: GainNode, note: Note, at: number): void {
    const voice = VOICES[note.part];
    const end = at + note.length * BEAT_S;
    const osc = ctx.createOscillator();
    osc.type = voice.type;
    osc.frequency.value = frequencyOf(note.midi);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(voice.gain, at + 0.02);
    gain.gain.setTargetAtTime(voice.gain * 0.5, at + 0.02, 0.25);
    gain.gain.setTargetAtTime(0, end, 0.08);
    osc.connect(gain).connect(master);
    osc.start(at);
    osc.stop(end + 0.5);
  }
}
