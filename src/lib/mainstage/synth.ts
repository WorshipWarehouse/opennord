/**
 * Nord Stage 3 synth → MainStage instrument.
 *
 * Nord's synth has five oscillator banks (Classic, Wave, Formant, Super, Sample).
 * Retro Synth is MainStage's closest single instrument: its Analog, Sync,
 * Wavetable and FM engines line up with the Classic bank and its
 * dual-oscillator modes, and it carries a filter, envelopes, an LFO and voice
 * controls. Formant waves and Nord's own samples have no direct equivalent, so
 * those are marked as picks.
 */
import type { Ns3Synth, Ns3SynthFilter } from '../ns3/decode';
import type { MainStageNote, MainStagePlugin, MainStageValue } from './types';

const CLASSIC_SHAPE: Record<string, string> = {
  'Sine': 'Sine',
  'Triangle': 'Triangle',
  'Saw': 'Sawtooth',
  'Square': 'Square',
  'Pulse 33': 'Pulse (width about 33%)',
  'Pulse 10': 'Pulse (width about 10%)',
  'ESaw': 'Sawtooth',
  'ESquare': 'Square',
};

const LFO_SHAPE: Record<string, string> = {
  'Triangle': 'Triangle',
  'Saw': 'Sawtooth',
  'Neg Saw': 'Sawtooth (inverted)',
  'Square': 'Square',
  'S/H': 'Sample & Hold',
};

const VOICE_MODE: Record<string, string> = { 'Poly': 'Poly', 'Legato': 'Legato', 'Mono': 'Mono' };

/** Second oscillator shape for the Nord "Mix…" dual-oscillator configurations. */
const MIX_SHAPE: Record<string, string> = {
  '5 MixSin': 'Sine',
  '6 MixTri': 'Triangle',
  '7 MixSaw': 'Sawtooth',
  '8 MixSqr': 'Square',
  '9 MixBell': 'Bell-like shape (pick by ear)',
  '10 MixNs1': 'Noise',
  '11 MixNs2': 'Noise',
};

const SHAPE_FOR_SUPER = (wave: string): string =>
  wave.includes('Square') ? 'Square' : wave.includes('Organ') ? 'Sine / Organ' : 'Sawtooth';

const numberIn = (text: string): number => {
  const n = Number.parseFloat(text);
  return Number.isFinite(n) ? n : 0;
};

/** Nord displays 0–10 knobs as "5.0"; show the same amount as a percent. */
export function amountPercent(text: string | undefined): string {
  if (text === undefined || !/^\s*\d+(?:\.\d+)?\s*$/.test(text)) return 'set by ear';
  const n = Number.parseFloat(text);
  if (!Number.isFinite(n) || n < 0 || n > 10) return 'set by ear';
  return `${Math.round(n * 10)}%`;
}

/** Nord oscillator 2 pitch ("Sub", "+7 semi", "0 semi") → Retro Synth Semitones value. */
export function semitonesOf(pitch: string): string {
  if (pitch === 'Sub') return '-12';
  const m = /^([+-]?\d+)\s*semi$/.exec(pitch.trim());
  if (!m) return 'set by ear';
  const n = Number.parseInt(m[1], 10);
  return `${n > 0 ? '+' : ''}${n}`;
}

/** Nord filter type → nearest Retro Synth filter (filter types are named by character: Sharp, Lush, Lush (Fat) …). */
function filterTypeValue(filter: Ns3SynthFilter): string {
  switch (filter.type) {
    case 'LP12': return 'LP Sharp (2-pole)';
    case 'LP24': return 'LP Lush (4-pole)';
    case 'Mini Moog': return 'LP Lush (Fat)';
    case 'LP+HP': return 'HP Sharp (nearest; Nord runs LP and HP together)';
    case 'BP24': return 'BP Sharp (nearest)';
    case 'HP24': return 'HP Sharp (nearest)';
    default: return filter.type;
  }
}

function filterValues(filter: Ns3SynthFilter, add: (control: string, value: string) => void): void {
  add('Filter Type', filterTypeValue(filter));
  if (filter.type === 'LP+HP') {
    // In Nord's LP+HP mode the resonance knob is the high-pass corner; the main cutoff is the low-pass corner.
    add('Cutoff', filter.resonance);
  } else {
    add('Cutoff', filter.cutoff);
    add('Resonance', filter.resonance);
  }
  add('Key (Follow)', filter.kbTrack === 'Off' ? '0 (off)' : filter.kbTrack === '1' ? 'Full' : filter.kbTrack);
  add('Filter Drive', filter.drive === 'Off' ? 'Off' : filter.drive);
}

function filterNote(filter: Ns3SynthFilter): string {
  if (filter.type === 'LP+HP') {
    return `Nord LP+HP runs a low pass at ${filter.cutoff} and a high pass at ${filter.resonance}. Retro Synth does one filter; pick HP Sharp or LP and match both corners by ear.`;
  }
  return `Cutoff ${filter.cutoff}, resonance ${filter.resonance}, Nord type ${filter.type}. Retro Synth's filter types are named by character (Sharp, Lush, Lush (Fat) …) and sound different, so set them by ear.`;
}

function envelopeValues(s: Ns3Synth, add: (control: string, value: string) => void): void {
  add('Volume Envelope Attack', s.envAmp.attack);
  add('Volume Envelope Decay', s.envAmp.decay);
  add('Volume Envelope Release', s.envAmp.release);
  add('Velocity', s.envAmp.velocity === 'Off' ? 'Off' : s.envAmp.velocity);
  add('Filter Envelope Attack', s.envMod.attack);
  add('Filter Envelope Decay', s.envMod.decay);
  add('Filter Envelope Release', s.envMod.release);
}

function lfoValues(s: Ns3Synth, add: (control: string, value: string) => void): void {
  add('LFO Waveform', LFO_SHAPE[s.lfo.wave] ?? s.lfo.wave);
  if (s.lfo.masterClock) add('LFO Sync', 'On');
  add('LFO Rate', s.lfo.rate);
}

function voiceValues(s: Ns3Synth, add: (control: string, value: string) => void, skipUnison = false): void {
  add('Polyphony', VOICE_MODE[s.voice] ?? s.voice);
  if (!skipUnison) add('Unison', s.unison === 'Off' ? 'Off' : s.unison);
  add('Glide', numberIn(s.glide) > 0 ? `On — set Time by ear (Nord ${s.glide} of 10)` : 'Off');
  add('Vibrato', s.vibrato === 'Off' ? 'Off' : `On — ${s.vibrato} (set the vibrato controls by ear)`);
}

function voiceNote(s: Ns3Synth): string {
  return `Polyphony ${s.voice}, unison ${s.unison}, glide ${s.glide} (0–10), vibrato ${s.vibrato}. Check the glide time and unison width by ear.`;
}

export interface SynthMapping {
  instrument: MainStagePlugin;
  arpeggiator?: MainStagePlugin;
  notes: MainStageNote[];
}

/**
 * Map one decoded Stage 3 synth (a program panel's, or a synth preset's) to a
 * MainStage instrument plus the notes explaining what is close and what is a pick.
 */
export function mapSynth(s: Ns3Synth, opts: { sampleName?: string } = {}): SynthMapping {
  const notes: MainStageNote[] = [];
  const note = (group: MainStageNote['group'], field: string, text: string): void => { notes.push({ group, field, text }); };
  const arena = s.oscillator;
  const cfg = arena.config;

  let arpeggiator: MainStagePlugin | undefined;
  if (s.arp.on) {
    arpeggiator = {
      name: 'Arpeggiator',
      values: [
        { control: 'Direction', value: s.arp.pattern },
        { control: 'Octaves', value: s.arp.range },
        ...(s.arp.masterClock ? [{ control: 'Sync', value: 'On' }] : []),
        { control: 'Rate', value: s.arp.rate },
      ],
      note: 'Insert the Arpeggiator MIDI plug-in above the instrument.',
    };
    note('pick', 'Synth arpeggiator', `The Nord arpeggiator is on (${s.arp.range}, ${s.arp.pattern}, ${s.arp.rate}). Add MainStage's Arpeggiator MIDI plug-in above the instrument and set it from the values on the left.`);
  }

  // ── Sample bank: the sound is a Nord sample, so Sampler is the target ──────
  if (arena.type === 'Sample') {
    const instrument: MainStagePlugin = {
      name: 'Sampler',
      ...(opts.sampleName ? { preset: `Nord sample: ${opts.sampleName}` } : {}),
      values: [],
      note: 'Load the same sample in Sampler, or pick the nearest one.',
    };
    note('pick', 'Synth sample', opts.sampleName
      ? `The Nord synth plays the sample "${opts.sampleName}". Add that sample to Sampler (or pick the nearest one).`
      : 'The Nord synth plays a sample. Load the same sample in Sampler, or pick the nearest one.');
    note('close', 'Synth amp envelope', `Nord values: attack ${s.envAmp.attack}, decay ${s.envAmp.decay}, release ${s.envAmp.release}, velocity ${s.envAmp.velocity}. Set Sampler's envelope to match.`);
    note('close', 'Synth filter', `${filterNote(s.filter)} Nord filter type: ${s.filter.type}.`);
    return { instrument, ...(arpeggiator ? { arpeggiator } : {}), notes };
  }

  // ── Formant bank: vowel waves, no direct MainStage instrument ─────────────
  if (arena.type === 'Formant') {
    const instrument: MainStagePlugin = {
      name: 'Alchemy',
      values: [],
      note: 'Nord Formant waves are vowel sounds. Pick an Alchemy formant or vowel sound and shape it by ear.',
    };
    note('pick', 'Synth oscillator', `Nord Formant wave "${arena.waveform}". Retro Synth has no formant waves; pick an Alchemy formant/vowel sound.`);
    note('close', 'Synth filter', `${filterNote(s.filter)} Nord filter type: ${s.filter.type}, cutoff ${s.filter.cutoff}, resonance ${s.filter.resonance}.`);
    return { instrument, ...(arpeggiator ? { arpeggiator } : {}), notes };
  }

  const values: MainStageValue[] = [];
  const add = (control: string, value: string): void => { values.push({ control, value }); };

  const isSync = arena.type === 'Classic' && cfg === '3 Sync';
  const isFm = arena.type === 'Classic' && (cfg === '12 FM1' || cfg === '13 FM2');
  const isRing = arena.type === 'Classic' && cfg === '14 RM';
  const engine = arena.type === 'Wave' ? 'Wavetable' : isSync ? 'Sync' : isFm ? 'FM' : 'Analog';
  add('Engine', engine);

  // ── Oscillator ─────────────────────────────────────────────────────────────
  if (isRing) {
    note('pick', 'Synth oscillator', `Nord dual-oscillator config "${cfg}" (ring modulation) has no Retro Synth control. Use Retro Synth Analog as the base and add Ringshifter after it, or pick an Alchemy sound.`);
  } else if (arena.type === 'Wave') {
    add('Shape 1', `nearest wavetable to Nord "${arena.waveform}"`);
    note('close', 'Synth oscillator', `Nord Wave table "${arena.waveform}" has no exact Retro Synth wavetable. Pick the nearest one on the Wavetable engine and sweep its position by ear.`);
  } else if (arena.type === 'Super') {
    add('Shape 1', SHAPE_FOR_SUPER(arena.waveform));
    add('Voice Stacking', 'On');
    add('Voice Detune', 'add detune until the width matches the Nord Super wave');
    note('close', 'Synth oscillator', `Nord Super wave "${arena.waveform}" is Nord-specific. Retro Synth Analog with Voice Stacking is the close match; start from ${SHAPE_FOR_SUPER(arena.waveform)} and set Voice Detune by ear.`);
  } else if (isFm) {
    note('close', 'Synth oscillator', `Nord dual-oscillator config "${cfg}" is FM with oscillator 2 at ${arena.pitch}. Retro Synth's FM engine is the close match; set its FM and Harmonic controls by ear.`);
  } else {
    const shape1 = CLASSIC_SHAPE[arena.waveform] ?? arena.waveform;
    add('Shape 1', shape1);
    if (isSync) {
      add('Shape 2', shape1);
      add('Semitones', semitonesOf(arena.pitch));
      add('Sync', 'raise until the tone matches the Nord sync');
      add('Mix', '50% (set to taste)');
      note('close', 'Synth oscillator', `Nord config "${cfg}" (sync) maps to Retro Synth's Sync engine, with oscillator 2 at ${arena.pitch} (Semitones). Set the Sync knob by ear.`);
    } else if (cfg === 'None') {
      add('Mix', 'Shape 1 only');
      note('carried', 'Synth oscillator', `Classic wave "${arena.waveform}" → Retro Synth Analog ${shape1}; no second oscillator (config None).`);
    } else if (cfg === '1 Pitch') {
      add('Shape 2', shape1);
      add('Semitones', semitonesOf(arena.pitch));
      add('Mix', '50% (set to taste)');
      note('carried', 'Synth oscillator', `Classic wave "${arena.waveform}" → Retro Synth Analog ${shape1}, second oscillator at ${arena.pitch} (Semitones).`);
    } else if (cfg === '2 Shape') {
      add('Shape 2', 'second shape (pick by ear)');
      add('Semitones', semitonesOf(arena.pitch));
      add('Mix', '50% (set to taste)');
      note('close', 'Synth oscillator', `Nord config "2 Shape" adds a second waveform; pick it on Retro Synth's Shape 2 and set Mix by ear.`);
    } else if (cfg === '4 Detune') {
      add('Shape 2', shape1);
      add('Semitones', semitonesOf(arena.pitch));
      add('Cents', 'add cents until the beating matches the Nord');
      add('Mix', '50% (set to taste)');
      note('close', 'Synth oscillator', `Nord config "4 Detune" thickens the wave with a detuned second oscillator at ${arena.pitch}. Use Cents until it matches.`);
    } else if (MIX_SHAPE[cfg]) {
      add('Shape 2', MIX_SHAPE[cfg]);
      add('Semitones', semitonesOf(arena.pitch));
      add('Mix', 'set by ear');
      note('close', 'Synth oscillator', `Nord config "${cfg}" mixes a second waveform into the Classic wave "${arena.waveform}". Retro Synth Shape 1/Shape 2 is the close match; set Mix by ear.`);
    } else {
      note('close', 'Synth oscillator', `Nord oscillator setting "${cfg}" with wave "${arena.waveform}" maps to Retro Synth Analog; check it by ear.`);
    }
  }

  // ── Filter, envelopes, LFO, voice ──────────────────────────────────────────
  filterValues(s.filter, add);
  envelopeValues(s, add);
  lfoValues(s, add);
  voiceValues(s, add, arena.type === 'Super');

  const instrument: MainStagePlugin = {
    name: 'Retro Synth',
    values,
    note: 'Retro Synth is MainStage\'s closest match to the Nord synth. Check filter, envelope and LFO amounts by ear.',
  };

  if (arena.type === 'Classic' || arena.type === 'Super' || arena.type === 'Wave') {
    note('close', 'Synth filter', filterNote(s.filter));
    note('close', 'Synth envelopes', `Envelope times from the Nord display: amp A ${s.envAmp.attack} / D ${s.envAmp.decay} / R ${s.envAmp.release} (velocity ${s.envAmp.velocity}); mod env A ${s.envMod.attack} / D ${s.envMod.decay} / R ${s.envMod.release}. Retro Synth's curves differ, so check by ear.`);
    note('close', 'Synth LFO', `LFO wave ${s.lfo.wave}, rate ${s.lfo.rate}${s.lfo.masterClock ? ' (synced to master clock)' : ''}. The Stage 3 synth block stores no LFO amount; set the LFO depth in Retro Synth by ear.`);
    if (s.voice !== 'Poly' || s.unison !== 'Off' || numberIn(s.glide) > 0 || s.vibrato !== 'Off') {
      note('close', 'Synth voice', voiceNote(s));
    }
  }

  return { instrument, ...(arpeggiator ? { arpeggiator } : {}), notes };
}
