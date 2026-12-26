import { describe, it, expect } from 'vitest';
import type { Ns3Split } from '../ns3/decode';
import { layerKeyRanges, midiName, nameMidi, keyRangeText, splitCrossfadeNotes } from './keys';

function split(points: { on: boolean; note: string; xfade?: string }[], on = true): Ns3Split {
  const all = [...points, ...Array.from({ length: Math.max(0, 3 - points.length) }, () => ({ on: false, note: 'C4', xfade: 'none' }))];
  return {
    on,
    points: all.slice(0, 3).map((p) => ({ on: p.on, note: p.note, xfade: p.xfade ?? 'none' })),
  };
}

describe('MainStage key ranges', () => {
  it('converts between MIDI numbers and note names (C4 = 60)', () => {
    expect(nameMidi('C4')).toBe(60);
    expect(nameMidi('F#3')).toBe(54);
    expect(nameMidi('Bb2')).toBe(46);
    expect(midiName(60)).toBe('C4');
    expect(midiName(0)).toBe('C-1');
    expect(midiName(127)).toBe('G9');
    expect(nameMidi('nope')).toBeNull();
  });

  it('gives the whole keyboard with no split', () => {
    expect(layerKeyRanges('ooo1', null)).toEqual({ whole: true, ranges: [] });
    expect(layerKeyRanges('1ooo', split([{ on: true, note: 'C4' }], false))).toEqual({ whole: true, ranges: [] });
    expect(layerKeyRanges('1111', split([{ on: true, note: 'C4' }]))).toEqual({ whole: true, ranges: [] });
  });

  it('sets each zone from one split point', () => {
    const s = split([{ on: true, note: 'C4' }]);
    expect(layerKeyRanges('1ooo', s)).toEqual({ whole: false, ranges: [{ low: 'C-1', high: 'B3' }] });
    expect(layerKeyRanges('ooo1', s)).toEqual({ whole: false, ranges: [{ low: 'C4', high: 'G9' }] });
    // With one split point, zones 1–3 are one merged stretch above C4, so a layer flagged for zone 1 plays C4 up.
    expect(layerKeyRanges('o1oo', s)).toEqual({ whole: false, ranges: [{ low: 'C4', high: 'G9' }] });
    expect(layerKeyRanges('111o', s)).toEqual({ whole: true, ranges: [] });
  });

  it('merges zones when the split point between them is off', () => {
    // Low on at C4, Mid off, High on at C5: zones 1 and 2 merge into C4..B4.
    const s = split([{ on: true, note: 'C4' }, { on: false, note: 'C5' }, { on: true, note: 'C5' }]);
    // Layer flagged only for zone 2 still plays the merged C4..B4 stretch, nothing below or above.
    expect(layerKeyRanges('oo1o', s)).toEqual({ whole: false, ranges: [{ low: 'C4', high: 'B4' }] });
    // A layer on zones 2 and 3 plays C4 up.
    expect(layerKeyRanges('oo11', s)).toEqual({ whole: false, ranges: [{ low: 'C4', high: 'G9' }] });
  });

  it('handles two split points', () => {
    const s = split([{ on: true, note: 'F2' }, { on: true, note: 'C4' }]);
    expect(layerKeyRanges('o1oo', s)).toEqual({ whole: false, ranges: [{ low: 'F2', high: 'B3' }] });
    expect(layerKeyRanges('oo1o', s)).toEqual({ whole: false, ranges: [{ low: 'C4', high: 'G9' }] });
  });

  it('names crossfaded split points', () => {
    const s = split([{ on: true, note: 'C4', xfade: '+/- 6 semitones' }, { on: true, note: 'C5', xfade: '+/- 12 semitones' }]);
    expect(splitCrossfadeNotes(s)).toEqual([
      { note: 'C4', semitones: '6' },
      { note: 'C5', semitones: '12' },
    ]);
    expect(splitCrossfadeNotes(null)).toEqual([]);
  });

  it('prints key ranges for the sheet', () => {
    expect(keyRangeText([])).toBe('Whole keyboard');
    expect(keyRangeText([{ low: 'C4', high: 'C4' }])).toBe('C4');
    expect(keyRangeText([{ low: 'C-1', high: 'B3' }, { low: 'C4', high: 'G9' }])).toBe('C-1–B3, C4–G9');
  });
});
