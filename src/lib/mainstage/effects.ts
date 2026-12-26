/**
 * Nord Stage 3 effects → MainStage audio effects.
 *
 * Every Stage 3 effect block goes to the MainStage plug-in with the same job:
 * Rotary → Rotor Cabinet, Tremolo → Tremolo, Ring Mod → Ringshifter, wah and
 * auto-wah → Pedalboard, Phaser/Flanger/Chorus → the MainStage modulation
 * plug-ins, Delay → Stereo Delay / Tape Delay, Amp/EQ → Amp Designer (or
 * Channel EQ in filter mode), Comp → Compressor, Reverb → ChromaVerb.
 * MainStage's models differ from the Nord's, so every mapping is a close match
 * and says what to check by ear.
 *
 * A block with a source selector goes on that engine's channel strip. A block
 * without one (Comp, Reverb) goes on the panel's Aux channel strip. A block
 * whose source engine is off has nothing to process and is left out.
 */
import { settingOf, type FxBlock } from '../clavia/fx-block';
import type { MainStageEffect, MainStageLayer, MainStageNote, MainStagePlugin, MainStageValue } from './types';
import { amountPercent } from './synth';

/** Nord amp models → the nearest Amp Designer model. */
const AMP_MODEL: Record<string, string> = {
  Clean: 'Mini Black Panel Combo',
  Twin: 'Silver Panel Combo',
  JC: 'Mini Black Panel Combo',
  Small: 'Small Tweed Combo',
};

export interface PanelFxInput {
  panelId: 'A' | 'B';
  blocks: FxBlock[];
  organ?: MainStageLayer;
  piano?: MainStageLayer;
  synth?: MainStageLayer;
}

export interface PanelFxResult {
  effects: MainStageEffect[];
  notes: MainStageNote[];
}

interface Host {
  id: string;
  label: string;
}

interface BlockMapping {
  plugin: MainStagePlugin;
  group: MainStageNote['group'];
  field: string;
  text: string;
}

const settingText = (block: FxBlock, id: string): string => settingOf(block, id)?.text ?? '';

function amountValue(text: string): string {
  if (text === '') return 'set by ear';
  return `${amountPercent(text)} (Nord ${text} of 10)`;
}

/** Resolve the channel strip a block belongs on; null when its source engine is off in the panel. */
function hostFor(block: FxBlock, panelId: 'A' | 'B', layers: Record<string, MainStageLayer | undefined>): Host | null {
  if (block.source !== undefined) {
    const layer = layers[block.source];
    if (!layer) return null;
    return { id: layer.id, label: layer.title };
  }
  return { id: `aux-${panelId}`, label: `Aux ${panelId}` };
}

function mapRotary(block: FxBlock): BlockMapping {
  const speed = settingText(block, 'speed');
  const drive = settingText(block, 'drive');
  const rotation = speed === 'Stop' ? 'Brake' : speed === 'Fast' ? 'Fast' : 'Slow';
  return {
    plugin: {
      name: 'Rotor Cabinet',
      values: [
        { control: 'Rotation', value: rotation },
        { control: 'Drive', value: amountValue(drive) },
        { control: 'Cabinet Type', value: 'Wood' },
      ],
      note: 'Nord Rotary speed and drive → Rotor Cabinet. Pick the cabinet by ear.',
    },
    group: 'close',
    field: 'Rotary',
    text: `Nord Rotary (speed ${speed}, drive ${drive}) → MainStage Rotor Cabinet. Speed ${speed} → Rotation ${rotation}. Drive and cabinet are close matches; check them by ear.`,
  };
}

function mapEffect1(block: FxBlock, sync: boolean): BlockMapping {
  const type = block.type ?? '';
  const rate = settingText(block, 'rate');
  const amount = settingText(block, 'amount');
  const depth = amountPercent(amount);
  const rateValues = (control: string): MainStageValue[] => (sync
    ? [{ control: 'Sync', value: 'On' }, { control, value: rate }]
    : [{ control, value: rate }]);
  const rateText = `${rate}${sync ? ', synced to the master clock' : ''}`;

  switch (type) {
    case 'Panning':
      return {
        plugin: {
          name: 'Tremolo',
          values: [...rateValues('Rate'), { control: 'Depth', value: depth }],
          note: 'Nord Panning moves the sound left and right. MainStage Tremolo moves volume, so check the stereo movement by ear.',
        },
        group: 'close',
        field: 'Effect 1 (Panning)',
        text: `Nord Panning (rate ${rateText}, amount ${amount}) → MainStage Tremolo. Tremolo is a level modulation, not a true pan; check it by ear.`,
      };
    case 'Tremolo':
      return {
        plugin: {
          name: 'Tremolo',
          values: [...rateValues('Rate'), { control: 'Depth', value: depth }],
          note: 'Nord Tremolo → MainStage Tremolo. Set the wave shape by ear.',
        },
        group: 'close',
        field: 'Effect 1 (Tremolo)',
        text: `Nord Tremolo (rate ${rateText}, amount ${amount}) → MainStage Tremolo. Set Rate and Depth, and check the shape by ear.`,
      };
    case 'Ring Mod':
      return {
        plugin: {
          name: 'Ringshifter',
          values: [
            { control: 'OSC Ring Mod', value: 'On' },
            { control: 'Frequency', value: `set by ear for Nord rate ${rate}` },
            { control: 'Dry/Wet', value: depth },
          ],
          note: 'Nord Ring Mod → Ringshifter with the OSC Ring Mod mode button on. The Nord rate (0–10) is not in hertz, so tune Frequency by ear.',
        },
        group: 'close',
        field: 'Effect 1 (Ring Mod)',
        text: `Nord Ring Mod (rate ${rate}, amount ${amount}) → Ringshifter in OSC Ring Mod mode. Tune Frequency by ear.`,
      };
    case 'Wah-Wah':
      return {
        plugin: {
          name: 'Pedalboard',
          values: [
            { control: 'Stompbox', value: 'Classic Wah' },
            { control: 'Pedal', value: 'Expression pedal (or move the on-screen pedal)' },
          ],
          note: 'Nord Wah-Wah is a pedal wah. Add Pedalboard with Classic Wah and move it with an expression pedal.',
        },
        group: 'pick',
        field: 'Effect 1 (Wah-Wah)',
        text: `Nord Wah-Wah is controlled by a pedal (rate ${rateText}, amount ${amount} are not used by it). Add Pedalboard with Classic Wah and an expression pedal, and sweep the sound by ear.`,
      };
    case 'Auto-Wah 1':
    case 'Auto-Wah 2':
      return {
        plugin: {
          name: 'Pedalboard',
          values: [
            { control: 'Stompbox', value: 'Auto-Funk (auto-wah)' },
            { control: 'Sensitivity', value: 'set until it opens on your playing' },
            { control: 'Cutoff', value: 'set by ear' },
            { control: 'BP/LP', value: 'LP' },
            { control: 'Up/Down', value: 'match the Nord sweep by ear' },
          ],
          note: 'Nord Auto-Wah sweeps with Rate and Amount. MainStage Auto-Funk follows your playing level, so set Sensitivity and Cutoff by ear.',
        },
        group: 'close',
        field: `Effect 1 (${type})`,
        text: `Nord ${type} (rate ${rateText}, amount ${amount}) → Pedalboard Auto-Funk. Auto-Funk is envelope-following, not LFO-driven; set Sensitivity and Cutoff by ear.`,
      };
    default:
      return {
        plugin: { name: 'Alchemy', values: [], note: `No direct MainStage match for Nord Effect 1 type "${type}"; pick an effect by ear.` },
        group: 'pick',
        field: 'Effect 1',
        text: `Nord Effect 1 type "${type}" has no direct MainStage mapping. Pick an effect by ear (rate ${rateText}, amount ${amount}).`,
      };
  }
}

function mapEffect2(block: FxBlock): BlockMapping {
  const type = block.type ?? '';
  const rate = settingText(block, 'rate');
  const amount = settingText(block, 'amount');
  const depth = amountPercent(amount);

  switch (type) {
    case 'Phaser 1':
    case 'Phaser 2':
      return {
        plugin: {
          name: 'Phaser',
          values: [{ control: 'Rate', value: rate }, { control: 'Depth', value: depth }],
          note: 'Nord Phaser 1 and 2 are two voicings. Pick the nearest mode on MainStage Phaser and check the sweep by ear.',
        },
        group: 'close',
        field: `Effect 2 (${type})`,
        text: `Nord ${type} (rate ${rate}, amount ${amount}) → MainStage Phaser. Pick the mode nearest the Nord and check feedback by ear.`,
      };
    case 'Flanger':
      return {
        plugin: {
          name: 'Flanger',
          values: [{ control: 'Rate', value: rate }, { control: 'Depth', value: depth }],
          note: 'Nord Flanger → MainStage Flanger. Check feedback and delay by ear.',
        },
        group: 'close',
        field: 'Effect 2 (Flanger)',
        text: `Nord Flanger (rate ${rate}, amount ${amount}) → MainStage Flanger. Set feedback and delay by ear.`,
      };
    case 'Vibe':
      return {
        plugin: {
          name: 'Pedalboard',
          values: [
            { control: 'Stompbox', value: 'The Vibe' },
            { control: 'Speed', value: rate },
            { control: 'Depth', value: depth },
          ],
          note: 'Nord Vibe → Pedalboard\'s The Vibe. Check the intensity and tone by ear.',
        },
        group: 'close',
        field: 'Effect 2 (Vibe)',
        text: `Nord Vibe (rate ${rate}, amount ${amount}) → Pedalboard The Vibe. Set Speed and Depth, and check the tone by ear.`,
      };
    case 'Chorus 1':
    case 'Chorus 2':
      return {
        plugin: {
          name: 'Chorus',
          values: [{ control: 'Rate', value: rate }, { control: 'Intensity', value: depth }, { control: 'Mix', value: 'set by ear' }],
          note: 'Nord Chorus 1 and 2 are two voicings. Pick the nearest on MainStage Chorus and mix it by ear.',
        },
        group: 'close',
        field: `Effect 2 (${type})`,
        text: `Nord ${type} (rate ${rate}, amount ${amount}) → MainStage Chorus. Pick the nearest voicing and set Mix by ear.`,
      };
    default:
      return {
        plugin: { name: 'Alchemy', values: [], note: `No direct MainStage match for Nord Effect 2 type "${type}"; pick an effect by ear.` },
        group: 'pick',
        field: 'Effect 2',
        text: `Nord Effect 2 type "${type}" has no direct MainStage mapping. Pick an effect by ear (rate ${rate}, amount ${amount}).`,
      };
  }
}

function mapDelay(block: FxBlock): BlockMapping {
  const analog = block.switches?.analog === true;
  const pingPong = block.switches?.pingPong === true;
  const synced = block.switches?.masterClock === true;
  const rate = settingText(block, 'rate');
  const feedback = settingText(block, 'feedback');
  const mix = settingText(block, 'mix');
  const filter = settingText(block, 'filter');
  // Ping pong lives in Stereo Delay's routing, so a ping-pong delay uses Stereo Delay even in Analog mode.
  const name = !analog || pingPong ? 'Stereo Delay' : 'Tape Delay';
  const values: MainStageValue[] = [];
  if (synced) {
    values.push({ control: 'Tempo Sync', value: 'On' }, { control: 'Note', value: rate });
  } else {
    values.push({ control: 'Delay Time', value: rate });
  }
  values.push({ control: 'Feedback', value: amountValue(feedback) }, { control: 'Mix', value: amountValue(mix) });
  if (name === 'Stereo Delay') {
    values.push({ control: 'Routing', value: pingPong ? 'Ping Pong L/R' : 'Straight' });
  }
  if (filter === 'Bypass' || filter === 'LP' || filter === 'BP') {
    values.push({ control: 'High Cut', value: filter === 'Bypass' ? '20 kHz (off)' : 'set by ear (Nord filter LP)' });
  }
  if (filter === 'Bypass' || filter === 'HP' || filter === 'BP') {
    values.push({ control: 'Low Cut', value: filter === 'Bypass' ? '20 Hz (off)' : 'set by ear (Nord filter HP)' });
  }
  const analogNote = analog && pingPong ? ' Nord Analog mode is tape-style; Tape Delay has no ping-pong routing, so Stereo Delay is the pick.' : '';
  return {
    plugin: {
      name,
      values,
      note: `Nord Delay → MainStage ${name}.${analogNote}`,
    },
    group: 'close',
    field: 'Delay',
    text: `Nord Delay (${analog ? 'Analog (tape) mode' : 'digital mode'}${synced ? ', master clock' : ''}, rate ${rate}, feedback ${feedback}, mix ${mix}, filter ${filter}${pingPong ? ', ping pong' : ''}) → MainStage ${name}.${analogNote}`,
  };
}

function mapAmpEq(block: FxBlock): BlockMapping {
  const type = block.type ?? '';
  const drive = settingText(block, 'drive');
  if (type === 'LP24' || type === 'HP24') {
    const frequency = settingText(block, 'frequency');
    const resonance = settingText(block, 'resonance');
    const dryWet = settingText(block, 'dryWet');
    const band = type === 'LP24' ? 'Band 8 Low Pass' : 'Band 1 High Pass';
    return {
      plugin: {
        name: 'Channel EQ',
        values: [
          { control: band, value: 'On' },
          { control: 'Frequency', value: frequency },
          { control: 'Slope', value: '24 dB/octave' },
          { control: 'Q', value: `set by ear for Nord resonance ${resonance} of 10` },
        ],
        note: `Nord Amp/EQ filter mode (${type} at ${frequency}, resonance ${resonance}, dry/wet ${dryWet}, drive ${drive}). Channel EQ's band 1 is the high pass and band 8 the low pass; use its Q control for resonance and set drive and dry/wet by ear.`,
      },
      group: 'close',
      field: 'Amp/EQ (filter)',
      text: `Nord Amp/EQ filter ${type} at ${frequency} (resonance ${resonance}, dry/wet ${dryWet}, drive ${drive}) → Channel EQ ${band}, slope 24 dB/octave. Set Q for resonance and match drive by ear.`,
    };
  }
  const model = AMP_MODEL[type] ?? 'Mini Black Panel Combo';
  const bass = settingText(block, 'bass');
  const mid = settingText(block, 'mid');
  const treble = settingText(block, 'treble');
  const midFreq = settingText(block, 'midFreq');
  return {
    plugin: {
      name: 'Amp Designer',
      values: [
        { control: 'Model', value: model },
        { control: 'Gain', value: amountValue(drive) },
        { control: 'Bass', value: bass },
        { control: 'Mids', value: mid },
        { control: 'Treble', value: treble },
      ],
      note: `Amp Designer carries the amp and its Bass/Mids/Treble EQ. The Nord's swept mid frequency (${midFreq}) has no Amp Designer control; add Channel EQ with a bell band at ${midFreq} if you need it.`,
    },
    group: 'close',
    field: 'Amp/EQ',
    text: `Nord Amp/EQ ${type} (drive ${drive}, bass ${bass}, mid ${mid}, treble ${treble}, mid freq ${midFreq}) → Amp Designer ${model}. Set gain by ear; add Channel EQ at ${midFreq} for the swept mid.`,
  };
}

function mapComp(block: FxBlock): BlockMapping {
  const amount = settingText(block, 'amount');
  const fast = block.switches?.fast === true;
  const response = fast ? 'short (fast response)' : 'normal';
  return {
    plugin: {
      name: 'Compressor',
      values: [
        { control: 'Threshold', value: `set by ear for Nord amount ${amount} of 10` },
        { control: 'Ratio', value: 'set by ear' },
        { control: 'Attack', value: response },
        { control: 'Release', value: response },
      ],
      note: 'Nord Comp → MainStage Compressor. Set threshold and ratio by ear; the Nord Fast switch uses shorter attack and release.',
    },
    group: 'close',
    field: 'Comp',
    text: `Nord Comp (amount ${amount}, ${fast ? 'fast' : 'normal'} response) → MainStage Compressor. Set threshold, ratio and knee by ear; ${fast ? 'use short attack and release for the Fast switch' : 'use the normal response'}.`,
  };
}

function mapReverb(block: FxBlock): BlockMapping {
  const type = block.type ?? '';
  const amount = settingText(block, 'amount');
  const bright = block.switches?.bright === true;
  const roomType = type.startsWith('Room') ? 'Room' : type.startsWith('Stage') ? 'Chamber' : 'Concert Hall';
  return {
    plugin: {
      name: 'ChromaVerb',
      values: [
        { control: 'Room Type', value: roomType },
        { control: 'Dry', value: '100%' },
        { control: 'Wet', value: amountPercent(amount) },
      ],
      note: `Nord Reverb → ChromaVerb. Pick the room and Decay nearest the Nord by ear${bright ? '; for the Nord Bright switch, raise the high band in the Damping EQ' : ''}.`,
    },
    group: 'close',
    field: 'Reverb',
    text: `Nord Reverb ${type} (amount ${amount}${bright ? ', bright' : ''}) → ChromaVerb ${roomType}. Set Decay and Wet by ear${bright ? '; raise the highs in the Damping EQ for Bright' : ''}.`,
  };
}

function mapBlock(block: FxBlock): BlockMapping | null {
  switch (block.name) {
    case 'Rotary': return mapRotary(block);
    case 'Effect 1': return mapEffect1(block, block.switches?.masterClock === true);
    case 'Effect 2': return mapEffect2(block);
    case 'Delay': return mapDelay(block);
    case 'Amp/EQ': return mapAmpEq(block);
    case 'Comp': return mapComp(block);
    case 'Reverb': return mapReverb(block);
    default: return null;
  }
}

/** Map every switched-on effect block of one panel to MainStage effects and notes. */
export function mapNs3Effects(input: PanelFxInput): PanelFxResult {
  const effects: MainStageEffect[] = [];
  const notes: MainStageNote[] = [];
  const layers: Record<string, MainStageLayer | undefined> = {
    Organ: input.organ,
    Piano: input.piano,
    Synth: input.synth,
  };

  for (const block of input.blocks) {
    if (!block.on) continue;
    const host = hostFor(block, input.panelId, layers);
    if (!host) {
      notes.push({
        group: 'dropped',
        field: block.name,
        text: `Set to ${block.source}, but panel ${input.panelId} has no ${block.source} sound switched on, so this effect has nothing to process. It is left out.`,
      });
      continue;
    }
    const mapped = mapBlock(block);
    if (!mapped) continue;
    const id = `${input.panelId}-${block.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    effects.push({
      id,
      title: `${host.label} · ${block.name}${block.type ? ` (${block.type})` : ''}`,
      host: host.id,
      hostLabel: host.label,
      plugin: mapped.plugin,
    });
    notes.push({ group: mapped.group, field: mapped.field, text: mapped.text });
  }

  return { effects, notes };
}
