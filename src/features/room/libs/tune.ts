/** レコードの曲の速さ（1 分あたりの拍数） */
export const TEMPO_BPM = 84;
const BEATS_PER_BAR = 4;

/** 曲の音。at・length は拍、midi は音の高さ（60 が中央のド） */
export type Note = { at: number; length: number; midi: number; part: 'chord' | 'bass' | 'melody' };

/** 小節ごとの低音・和音・メロディー（[拍, 長さ, 高さ]） */
const BARS: readonly {
  bass: number;
  chord: readonly number[];
  melody: readonly (readonly [number, number, number])[];
}[] = [
  {
    bass: 41,
    chord: [57, 60, 64],
    melody: [
      [0, 1, 72],
      [1.5, 0.5, 69],
      [2, 1.5, 67],
    ],
  },
  {
    bass: 40,
    chord: [55, 59, 62],
    melody: [
      [0.5, 0.5, 67],
      [1, 1, 71],
      [2.5, 1.5, 69],
    ],
  },
  {
    bass: 38,
    chord: [53, 57, 60],
    melody: [
      [0, 1, 69],
      [1.5, 0.5, 65],
      [2, 1.5, 64],
    ],
  },
  {
    bass: 36,
    chord: [52, 55, 59],
    melody: [
      [0.5, 0.5, 64],
      [1, 2.5, 67],
    ],
  },
  {
    bass: 41,
    chord: [57, 60, 64],
    melody: [
      [0, 0.5, 72],
      [0.5, 0.5, 74],
      [1, 1, 76],
      [2.5, 1, 72],
    ],
  },
  {
    bass: 40,
    chord: [55, 59, 62],
    melody: [
      [0, 1.5, 74],
      [2, 1.5, 71],
    ],
  },
  {
    bass: 38,
    chord: [53, 57, 60],
    melody: [
      [0.5, 0.5, 69],
      [1, 0.5, 72],
      [1.5, 1, 69],
      [3, 1, 67],
    ],
  },
  { bass: 43, chord: [53, 59, 62], melody: [[0, 3, 67]] },
];

/** 曲の長さ（拍）。終わったら頭から繰り返す */
export const TUNE_BEATS = BARS.length * BEATS_PER_BAR;

/** 曲のすべての音（始まる順） */
export const TUNE: readonly Note[] = BARS.flatMap(({ bass, chord, melody }, bar) => {
  const start = bar * BEATS_PER_BAR;
  const notes: Note[] = [
    { at: start, length: 1.75, midi: bass, part: 'bass' },
    { at: start + 2.5, length: 1.25, midi: bass, part: 'bass' },
  ];
  for (const midi of chord) {
    notes.push({ at: start + 1, length: 0.75, midi, part: 'chord' });
    notes.push({ at: start + 3, length: 0.75, midi, part: 'chord' });
  }
  for (const [at, length, midi] of melody)
    notes.push({ at: start + at, length, midi, part: 'melody' });
  return notes;
}).sort((a, b) => a.at - b.at);

export const frequencyOf = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
