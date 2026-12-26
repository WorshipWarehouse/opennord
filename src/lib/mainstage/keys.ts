/**
 * Nord Stage 3 keyboard split → MainStage key ranges.
 *
 * A Nord split point is the first key of the zone above it: with one split at
 * C4, keys below C4 are zone 0 and C4 up are the zone above. A split point that
 * is switched off merges the two zones either side, so a layer plays there when
 * its zone flags say yes in any zone of the merged stretch. The four flags read
 * left to right ("1ooo" … "1111"), the same as the Stage 3 decoder reports.
 */
import type { Ns3Split } from '../ns3/decode';
import type { MainStageKeyRange } from './types';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE_PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** MIDI note number → name, C4 = 60 (so 0 = C-1). */
export function midiName(midi: number): string {
  const n = Math.max(0, Math.min(127, Math.round(midi)));
  return `${NOTE_NAMES[n % 12]}${Math.floor(n / 12) - 1}`;
}

/** Note name ("C4", "F#3", "Bb2") → MIDI note number (C4 = 60), or null. */
export function nameMidi(name: string): number | null {
  const m = /^([A-G])([#b]?)(-?\d+)$/.exec(name.trim());
  if (!m) return null;
  const pitch = NOTE_PITCH[m[1]];
  const accidental = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return (Number(m[3]) + 1) * 12 + pitch + accidental;
}

export interface LayerZones {
  /** True when the layer plays the whole keyboard. */
  whole: boolean;
  ranges: MainStageKeyRange[];
}

/**
 * The keys a layer plays, from the program's split and the layer's zone flags.
 * Empty ranges with `whole: false` means the layer plays no key (its zones are all off).
 */
export function layerKeyRanges(kbZones: string, split: Ns3Split | null): LayerZones {
  const flags = kbZones.length === 4 ? [...kbZones].map((c) => c === '1') : [true, true, true, true];
  const points = split?.on ? split.points : [];
  const activePoints: { index: number; midi: number }[] = [];
  points.forEach((p, index) => {
    const midi = p.on ? nameMidi(p.note) : null;
    if (midi !== null) activePoints.push({ index, midi });
  });
  const anySplit = activePoints.length > 0;

  const plays = (key: number): boolean => {
    if (!anySplit) return flags.some(Boolean);
    let lowZone = 0;
    let highZone = 3;
    for (const point of activePoints) {
      if (key >= point.midi) lowZone = Math.max(lowZone, point.index + 1);
      else highZone = Math.min(highZone, point.index);
    }
    for (let z = lowZone; z <= highZone; z++) if (flags[z]) return true;
    return false;
  };

  const ranges: { low: number; high: number }[] = [];
  let start: number | null = null;
  for (let key = 0; key <= 127; key++) {
    if (plays(key)) {
      if (start === null) start = key;
    } else if (start !== null) {
      ranges.push({ low: start, high: key - 1 });
      start = null;
    }
  }
  if (start !== null) ranges.push({ low: start, high: 127 });

  if (ranges.length === 1 && ranges[0].low === 0 && ranges[0].high === 127) return { whole: true, ranges: [] };
  return {
    whole: false,
    ranges: ranges.map((r) => ({ low: midiName(r.low), high: midiName(r.high) })),
  };
}

/** Split crossfades in the Nord that cross the zone edges; MainStage needs overlapping key ranges to match. */
export function splitCrossfadeNotes(split: Ns3Split | null): { note: string; semitones: string }[] {
  if (!split?.on) return [];
  const out: { note: string; semitones: string }[] = [];
  for (const point of split.points) {
    if (!point.on || point.xfade === 'none') continue;
    const semitones = point.xfade.includes('12') ? '12' : '6';
    out.push({ note: point.note, semitones });
  }
  return out;
}

/** A tidy text form of a layer's key ranges, for the build sheet and report. */
export function keyRangeText(ranges: MainStageKeyRange[]): string {
  if (ranges.length === 0) return 'Whole keyboard';
  return ranges.map((r) => (r.low === r.high ? r.low : `${r.low}–${r.high}`)).join(', ');
}
