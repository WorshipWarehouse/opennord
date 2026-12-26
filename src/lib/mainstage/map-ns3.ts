/**
 * Nord Stage 3 program / synth preset → MainStage plan.
 *
 * MainStage cannot read Nord files, so this turns a decoded program into the
 * plan for rebuilding it in MainStage: one software-instrument channel strip
 * per active Nord engine, one MainStage plug-in per effect block, key ranges
 * from the Nord split, levels from the Nord dB display, and a note for every
 * setting that is exact, close, a pick, or left out.
 */
import { B3_FOOTAGE } from '../clavia/drawbars';
import { decodeNs3, type Ns3FieldKey, type Ns3Panel } from '../ns3/decode';
import { decodeNs3SynthPreset } from '../ns3/preset';
import { mapNs3Effects } from './effects';
import { layerKeyRanges, splitCrossfadeNotes } from './keys';
import { mapSynth } from './synth';
import type { MainStageLayer, MainStageNote, MainStagePlan, MainStagePlugin } from './types';

export interface MainStagePlanOptions {
  /** Patch name; defaults to the program's name from the file name, or a generic title. */
  name?: string;
  /** Resolve factory sample names from their ids (piano and synth sample layers). */
  sampleName?: (id: number, variation?: number) => string | undefined;
}

/** Limits shared by every kit. */
export const MAINSTAGE_GLOBAL_NOTES: readonly string[] = [
  'MainStage cannot open Nord files. This kit is a build sheet: create the channel strips, load the listed MainStage plug-ins and dial in the values.',
  'Nord engines, samples and effects differ from MainStage\'s. Settings in "Close match" are the nearest equivalent and need a check by ear.',
  'This kit has not been tried in MainStage by OpenNord. Check each step by ear.',
  'No Nord factory audio is in this kit.',
];

const MORPH_SOURCES: Record<string, string> = {
  morphWheel: 'Mod Wheel',
  morphAfterTouch: 'After Touch',
  morphCtrlPedal: 'Control Pedal',
};

/** Friendly names for the Nord settings a morph can move. */
const MORPH_FIELD_LABEL: Record<string, string> = {
  level: 'Level', kbZone: 'Keyboard Zone', octaveShift: 'Octave Shift',
  fltFreq: 'Filter Cutoff', fltRes: 'Filter Resonance', fltDrive: 'Filter Drive',
  fx1Amt: 'Effect 1 Amount', fx1RateClkDiv: 'Effect 1 Rate',
  fx2Amt: 'Effect 2 Amount', fx2Rate: 'Effect 2 Rate',
  dlyRateClkDiv: 'Delay Rate', dlyFeedback: 'Delay Feedback', dlyMix: 'Delay Mix',
  ampDrive: 'Amp/EQ Drive', ampMidFreq: 'Amp/EQ Frequency',
  ampTreble: 'Amp/EQ Treble', ampMid: 'Amp/EQ Mid', ampBass: 'Amp/EQ Bass',
  rvbAmt: 'Reverb Amount', cmpAmt: 'Comp Amount',
  ampEnvAtc: 'Amp Envelope Attack', ampEnvDcy: 'Amp Envelope Decay', ampEnvRls: 'Amp Envelope Release',
  modEnvAtc: 'Mod Envelope Attack', modEnvDcy: 'Mod Envelope Decay', modEnvRls: 'Mod Envelope Release',
  lfoRateClkDiv: 'LFO Rate', arpRateClkDiv: 'Arpeggiator Rate',
};

function prettify(name: string): string {
  const spaced = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** A readable name for a layout field, e.g. "effectsA.fx1Amt" → "Panel A · Effect 1 Amount". */
export function morphTargetLabel(field: string): string {
  const base = field.split('.morph')[0];
  if (base === 'common.leslieSpeed') return 'Rotary Speed';
  if (base === 'common.leslieDrv') return 'Rotary Drive';
  const dot = base.indexOf('.');
  if (dot < 0) return prettify(base);
  const block = base.slice(0, dot);
  const leaf = base.slice(dot + 1);
  const leafLabel = MORPH_FIELD_LABEL[leaf] ?? (/^db\d+$/.test(leaf) ? `Drawbar ${leaf.slice(2)}` : prettify(leaf));
  const panelMatch = /^(organ|piano|synthCommon|synth|effects)([AB])$/.exec(block);
  if (!panelMatch) return leafLabel;
  const [, kind, panel] = panelMatch;
  if (kind === 'effects') return `Panel ${panel} · ${leafLabel}`;
  const kindLabel = kind === 'synthCommon' ? 'Synth' : prettify(kind);
  return `Panel ${panel} · ${kindLabel} ${leafLabel}`;
}

/** Morph targets in a program as "Mod Wheel → Panel A · Effect 1 Amount" lines. */
export function morphTargetList(values: Partial<Record<Ns3FieldKey, number>>): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(values)) {
    if (!value) continue;
    const match = /\.(morphWheel|morphAfterTouch|morphCtrlPedal)$/.exec(key);
    if (!match) continue;
    out.push(`${MORPH_SOURCES[match[1]]} → ${morphTargetLabel(key)}`);
  }
  return out;
}

function transposeText(semitones: number): string {
  return `${semitones > 0 ? '+' : ''}${semitones} semitones`;
}

function mapOrgan(organ: Ns3Panel['organ']): { instrument: MainStagePlugin; notes: MainStageNote[] } {
  const notes: MainStageNote[] = [];
  const kind = organ.type;

  if (kind === 'Pipe1' || kind === 'Pipe2') {
    const label = kind === 'Pipe1' ? 'Pipe 1' : 'Pipe 2';
    notes.push({
      group: 'pick',
      field: 'Organ',
      text: `Nord ${label} is a church pipe organ. MainStage has no pipe organ instrument; pick the nearest Alchemy organ sound and build the registration by ear.`,
    });
    return {
      instrument: {
        name: 'Alchemy',
        values: [],
        note: 'MainStage has no pipe organ. Pick an Alchemy organ sound and set its stops by ear.',
      },
      notes,
    };
  }

  const values: MainStagePlugin['values'] = [];
  if (kind === 'B3') {
    B3_FOOTAGE.forEach((footage, i) => {
      values.push({ control: `Upper Manual ${footage}`, value: String(organ.drawbars[i] ?? 0) });
    });
    values.push({ control: 'Scanner Vibrato', value: organ.vibChorus.on ? organ.vibChorus.mode : 'Off' });
    values.push({ control: 'Percussion', value: organ.percussion.on ? 'On' : 'Off' });
    if (organ.percussion.on) {
      values.push({ control: 'Percussion Harmonic', value: organ.percussion.third ? '3rd' : '2nd' });
      values.push({ control: 'Percussion Decay', value: organ.percussion.fast ? 'Fast' : 'Slow' });
      values.push({ control: 'Percussion Volume', value: organ.percussion.soft ? 'Soft' : 'Normal' });
    }
  } else {
    // Vox and Farfisa name their vibrato positions differently, so keep the Nord label as a hint, not a Vintage B3 value.
    values.push({ control: 'Vintage B3 drawbars (left to right)', value: organ.drawbars.map((d, i) => `${i + 1}: ${d}`).join(', ') });
    values.push({ control: 'Vibrato / Chorus', value: organ.vibChorus.on ? `On — Nord ${organ.vibChorus.mode} (set by ear)` : 'Off' });
  }

  const instrument: MainStagePlugin = {
    name: 'Vintage B3',
    values,
    note: kind === 'B3'
      ? 'Vintage B3 is MainStage\'s tonewheel organ. Set the drawbars exactly as listed, then check percussion and vibrato by ear.'
      : `Nord ${kind} is a combo organ. Vintage B3 is the closest built-in; set the drawbars and vibrato by ear.`,
  };

  if (kind === 'B3') {
    notes.push({ group: 'carried', field: 'Organ drawbars', text: 'B3 drawbars 16′ to 1′ → Vintage B3 Upper Manual drawbars (0–8 levels).' });
    notes.push({
      group: 'carried',
      field: 'Organ percussion',
      text: organ.percussion.on
        ? `On: ${organ.percussion.third ? '3rd' : '2nd'} harmonic, ${organ.percussion.fast ? 'fast' : 'slow'} decay, ${organ.percussion.soft ? 'soft' : 'normal'} volume → Vintage B3 percussion.`
        : 'Off → Vintage B3 percussion off.',
    });
    notes.push({
      group: 'carried',
      field: 'Organ vibrato/chorus',
      text: `${organ.vibChorus.on ? organ.vibChorus.mode : 'Off'} → Vintage B3 Scanner Vibrato.`,
    });
    notes.push({ group: 'close', field: 'Organ tone', text: 'Vintage B3 is MainStage\'s own tonewheel model. Check key click, percussion level and leakage by ear.' });
  } else {
    notes.push({
      group: 'pick',
      field: 'Organ',
      text: `Nord ${kind} is a combo organ with no MainStage model. Vintage B3 is the closest built-in; set the drawbars and vibrato by ear.`,
    });
  }
  return { instrument, notes };
}

function mapPiano(piano: Ns3Panel['piano'], sampleName?: string): { instrument: MainStagePlugin; notes: MainStageNote[] } {
  const notes: MainStageNote[] = [];
  let instrument: MainStagePlugin;
  let pickTarget: string;

  switch (piano.type) {
    case 'Grand':
      instrument = { name: 'Studio Piano', preset: 'Concert Grand', values: [], note: 'Pick the Studio Piano instrument nearest the Nord grand by ear.' };
      pickTarget = 'Studio Piano';
      break;
    case 'Upright':
      instrument = { name: 'Studio Piano', preset: 'Vintage Upright', values: [], note: 'Pick the Studio Piano instrument nearest the Nord upright by ear.' };
      pickTarget = 'Studio Piano';
      break;
    case 'Electric':
      instrument = {
        name: 'Vintage Electric Piano',
        values: [{ control: 'Model', value: 'Nearest model (pick by ear)' }],
        note: 'Vintage Electric Piano has several electric piano models; pick the nearest by ear.',
      };
      pickTarget = 'Vintage Electric Piano';
      break;
    case 'Clav':
      instrument = {
        name: 'Vintage Clav',
        values: [{ control: 'Model', value: 'Nearest model (pick by ear)' }],
        note: 'Vintage Clav is MainStage\'s clavinet; pick the nearest model by ear.',
      };
      pickTarget = 'Vintage Clav';
      break;
    default:
      instrument = {
        name: 'Alchemy',
        values: [],
        note: `MainStage has no Nord ${piano.type} piano bank. Pick the nearest Alchemy sound by ear.`,
      };
      pickTarget = 'Alchemy';
  }

  instrument.values.push({ control: 'Timbre', value: piano.timbre });

  notes.push({
    group: 'pick',
    field: 'Piano sound',
    text: `The Nord ${piano.type} piano${sampleName ? ` ("${sampleName}")` : ''} is a Nord piano sound MainStage does not have. ${pickTarget} is the closest built-in; pick the preset or model nearest the Nord by ear.`,
  });
  notes.push({
    group: 'close',
    field: 'Piano timbre',
    text: `Nord timbre "${piano.timbre}" → set the instrument's tone or EQ by ear.`,
  });
  return { instrument, notes };
}

function splitNotes(split: ReturnType<typeof decodeNs3>['split']): MainStageNote[] {
  if (!split?.on) return [];
  const points = split.points.filter((p) => p.on);
  if (points.length === 0) return [];
  const notes: MainStageNote[] = [{
    group: 'carried',
    field: 'Split',
    text: `Keyboard split at ${points.map((p) => p.note).join(', ')}. Each layer's key range is set from it.`,
  }];
  for (const point of splitCrossfadeNotes(split)) {
    notes.push({
      group: 'close',
      field: 'Split crossfade',
      text: `The Nord split at ${point.note} fades ±${point.semitones} semitones. MainStage key ranges have no fade: overlap the two channel strips' key ranges around ${point.note} and lower the volume at the edges to match.`,
    });
  }
  return notes;
}

/** Turn a Stage 3 program (`.ns3f` / `.ns3l` bytes) into a MainStage plan. */
export function mainStageProgramPlan(bytes: Uint8Array, opts: MainStagePlanOptions = {}): MainStagePlan {
  const decoded = decodeNs3(bytes);
  if (!decoded.layoutMatched) throw new Error('This Stage 3 program could not be read, so it cannot be converted.');

  const name = opts.name ?? decoded.name ?? 'Nord Program';
  const layers: MainStageLayer[] = [];
  const effects: MainStagePlan['effects'] = [];
  const notes: MainStageNote[] = [];
  const globalTranspose = decoded.values['common.transposeEnable'] === 1 ? decoded.values['common.transposeValue'] ?? 0 : 0;

  for (const panel of decoded.panels) {
    const panelLayers: { organ?: MainStageLayer; piano?: MainStageLayer; synth?: MainStageLayer } = {};

    if (panel.organ.on) {
      const mapped = mapOrgan(panel.organ);
      const keys = layerKeyRanges(panel.organ.kbZones, decoded.split);
      const layer: MainStageLayer = {
        id: `${panel.id}-organ`,
        panel: panel.id,
        engine: 'organ',
        title: `Panel ${panel.id} · Organ`,
        instrument: mapped.instrument,
        keyRanges: keys.ranges,
        level: panel.organ.volume,
        transpose: transposeText(globalTranspose + panel.organ.octaveShift * 12),
      };
      layers.push(layer);
      panelLayers.organ = layer;
      notes.push(...mapped.notes);
    }

    if (panel.piano.on) {
      const sampleName = panel.piano.sampleId && opts.sampleName
        ? opts.sampleName(panel.piano.sampleId, panel.piano.sampleVariation)
        : undefined;
      const mapped = mapPiano(panel.piano, sampleName);
      const keys = layerKeyRanges(panel.piano.kbZones, decoded.split);
      const layer: MainStageLayer = {
        id: `${panel.id}-piano`,
        panel: panel.id,
        engine: 'piano',
        title: `Panel ${panel.id} · Piano`,
        instrument: mapped.instrument,
        keyRanges: keys.ranges,
        level: panel.piano.volume,
        transpose: transposeText(globalTranspose + panel.piano.octaveShift * 12),
      };
      layers.push(layer);
      panelLayers.piano = layer;
      notes.push(...mapped.notes);
    }

    if (panel.synth.on) {
      const sampleName = panel.synth.sampleId && opts.sampleName
        ? opts.sampleName(panel.synth.sampleId, 0)
        : undefined;
      const synthOctave = decoded.values[`synthCommon${panel.id}.octaveShift` as const] ?? 0;
      const mapped = mapSynth(panel.synth, sampleName ? { sampleName } : {});
      const keys = layerKeyRanges(panel.synth.kbZones, decoded.split);
      const layer: MainStageLayer = {
        id: `${panel.id}-synth`,
        panel: panel.id,
        engine: 'synth',
        title: `Panel ${panel.id} · Synth`,
        instrument: mapped.instrument,
        keyRanges: keys.ranges,
        level: panel.synth.volume,
        transpose: transposeText(globalTranspose + synthOctave * 12),
        ...(mapped.arpeggiator ? { arpeggiator: mapped.arpeggiator } : {}),
      };
      layers.push(layer);
      panelLayers.synth = layer;
      notes.push(...mapped.notes);
    }

    const mappedFx = mapNs3Effects({ panelId: panel.id, blocks: panel.fx, ...panelLayers });
    effects.push(...mappedFx.effects);
    notes.push(...mappedFx.notes);
  }

  if (decoded.panels.length === 0) {
    notes.push({ group: 'dropped', field: 'Program', text: 'No panel is switched on in this program, so there are no channel strips to build.' });
  }
  notes.push(...splitNotes(decoded.split));

  const morphs = morphTargetList(decoded.values);
  if (morphs.length > 0) {
    notes.push({
      group: 'pick',
      field: 'Morphs',
      text: `This program has morph targets: ${morphs.join('; ')}. Map a MainStage screen control to each morphed parameter to keep it, and set the end value by ear.`,
    });
  }

  return {
    schema: 'opennord-mainstage/1',
    patch: {
      name,
      source: 'Nord Stage 3 program (.ns3f or .ns3l)',
      notes: [...MAINSTAGE_GLOBAL_NOTES],
    },
    layers,
    effects,
    notes,
  };
}

/** Turn a Stage 3 synth preset (`.ns3y` bytes) into a MainStage plan for the synth channel strip. */
export function mainStagePresetPlan(bytes: Uint8Array, opts: MainStagePlanOptions = {}): MainStagePlan {
  const preset = decodeNs3SynthPreset(bytes);
  if (!preset.layoutMatched || !preset.synth) throw new Error('This Stage 3 synth preset could not be read, so it cannot be converted.');

  const name = opts.name ?? 'Nord Synth Preset';
  const sampleName = preset.synth.sampleId && opts.sampleName ? opts.sampleName(preset.synth.sampleId, 0) : undefined;
  const mapped = mapSynth(preset.synth, sampleName ? { sampleName } : {});

  const layer: MainStageLayer = {
    id: 'preset-synth',
    panel: 'preset',
    engine: 'synth',
    title: 'Synth',
    instrument: mapped.instrument,
    keyRanges: [],
    level: 'From the program (a synth preset has no level)',
    transpose: '0 semitones',
    ...(mapped.arpeggiator ? { arpeggiator: mapped.arpeggiator } : {}),
  };

  return {
    schema: 'opennord-mainstage/1',
    patch: {
      name,
      source: 'Nord Stage 3 synth preset (.ns3y)',
      notes: [
        ...MAINSTAGE_GLOBAL_NOTES,
        'A synth preset holds only the synth settings. Its level, key range and effects come from the program it is loaded into.',
      ],
    },
    layers: [layer],
    effects: [],
    notes: [
      { group: 'close', field: 'Program settings', text: 'A synth preset holds only the synth settings. Level, key range and effects come from the program the preset is loaded into.' },
      ...mapped.notes,
    ],
  };
}
