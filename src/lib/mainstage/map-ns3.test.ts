import { describe, it, expect } from 'vitest';
import { unzipSync } from 'fflate';
import { ns3SynthFile, ns3SynthPresetFile } from '../ns3/file.synth';
import {
  mainStagePresetPlan,
  mainStageProgramPlan,
  morphTargetLabel,
  morphTargetList,
  MAINSTAGE_GLOBAL_NOTES,
} from './map-ns3';
import { convertNs3PresetToMainStage, convertNs3ProgramToMainStage, buildMainStageKit } from './kit';
import { amountPercent, semitonesOf } from './synth';
import type { MainStagePlan, MainStagePlugin } from './types';

const decode = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);
const valueOf = (plugin: MainStagePlugin, control: string): string | undefined =>
  plugin.values.find((v) => v.control === control)?.value;

/** A Stage 3 program using every engine state the mapper handles: B3 on the low zone, synth on the high zone, split at C4. */
function fullProgram(overrides: Record<string, number> = {}): Uint8Array {
  return ns3SynthFile({
    'common.slotEnable': 1,
    'common.transposeEnable': 1,
    'common.transposeValue': 2,
    'common.splitEnable': 1,
    'common.splitLowEnable': 1,
    'common.splitMidEnable': 0, // firmware default has Mid on at F4
    'common.splitLowPos': 3, // C4
    'common.splitLowWidth': 1, // +/- 6 semitones
    'common.orgVibratoType': 1, // C1
    'common.leslieSpeed': 2, // Fast
    'organPresetIA.db1': 8,
    'organPresetIA.db2': 0,
    'organA.enable': 1,
    'organA.model': 0, // B3
    'organA.level': 127, // 0.0 dB
    'organA.kbZone': 0, // 1ooo
    'organA.octaveShift': 1,
    'organA.presetFocus': 0,
    'organPresetIA.vibratoEnable': 1,
    'organPresetIA.b3PercEnable': 1,
    'organPresetIA.b3PercHarmonic': 1, // 3rd
    'organPresetIA.b3PercSpeed': 1, // fast
    'organPresetIA.b3PercLevel': 1, // soft
    'pianoA.enable': 0,
    'synthCommonA.enable': 1,
    'synthCommonA.level': 127,
    'synthCommonA.kbZone': 3, // ooo1
    'synthA.oscBank': 0, // Classic
    'synthA.oscWave': 2, // Saw
    'synthA.oscConf': 1, // 1 Pitch
    'synthA.dualOscDetune': 19, // +7 semi
    'synthA.fltType': 1, // LP24
    'synthA.fltFreq': 64,
    'synthA.voiceMode': 2, // Mono
    'synthA.arpRun': 1,
    'synthA.arpRange': 1, // 2 Octaves
    'synthA.arpPattern': 2, // Up/Down
    'effectsA.leslieEnable': 1,
    'effectsA.leslieSrc': 0, // Organ
    'effectsA.fx1Enable': 1,
    'effectsA.fx1Type': 1, // Tremolo
    'effectsA.fx1Src': 2, // Synth
    'effectsA.fx1Amt': 64,
    'effectsA.fx1RateClkDiv': 64, // 1/2T when clock-synced
    'effectsA.fx1ClkEnable': 1,
    'effectsA.fx2Enable': 1,
    'effectsA.fx2Type': 4, // Chorus 1
    'effectsA.fx2Src': 0, // Organ
    'effectsA.fx2Rate': 64,
    'effectsA.fx2Amt': 64,
    'effectsA.dlyEnable': 1,
    'effectsA.dlySrc': 2, // Synth
    'effectsA.dlyClkEnable': 1,
    'effectsA.dlyRateClkDiv': 3968, // 3968 >> 7 = 31 → 1/4 on the 17-step clock table
    'effectsA.dlyFeedback': 64,
    'effectsA.dlyMix': 64,
    'effectsA.dlyFltType': 1, // LP
    'effectsA.dlyPingPong': 1,
    'effectsA.dlyMode': 1, // analog
    'effectsA.ampEnable': 1,
    'effectsA.ampSrc': 0, // Organ
    'effectsA.ampType': 1, // Twin
    'effectsA.ampDrive': 64,
    'effectsA.ampBass': -8,
    'effectsA.ampMid': 0,
    'effectsA.ampTreble': 12,
    'effectsA.ampMidFreq': 0, // 200 Hz
    'effectsA.cmpEnable': 1,
    'effectsA.cmpAmt': 64,
    'effectsA.cmpResponse': 1,
    'effectsA.rvbEnable': 1,
    'effectsA.rvbType': 4, // Hall 1
    'effectsA.rvbAmt': 50,
    'effectsA.rvbBright': 1,
    ...overrides,
  });
}

function synthPlan(values: Record<string, number>, opts: Parameters<typeof mainStageProgramPlan>[1] = {}) {
  const bytes = ns3SynthFile({
    'common.slotEnable': 1,
    'organA.enable': 0,
    'pianoA.enable': 0,
    'synthCommonA.enable': 1,
    'synthCommonA.level': 127,
    'synthCommonA.kbZone': 9,
    'synthA.oscBank': 0,
    'synthA.oscWave': 2, // Saw
    'synthA.oscConf': 0,
    'synthA.dualOscDetune': 12, // 0 semi
    ...values,
  });
  const plan = mainStageProgramPlan(bytes, opts);
  const layer = plan.layers[0];
  if (!layer) throw new Error('expected a synth layer');
  return { plan, layer };
}

const fields = (plan: MainStagePlan) => plan.notes.map((n) => n.field);

describe('MainStage program plan', () => {
  it('builds one channel strip per active engine, with key ranges, level and transpose', () => {
    const plan = mainStageProgramPlan(fullProgram(), { name: 'Test Patch' });
    expect(plan.schema).toBe('opennord-mainstage/1');
    expect(plan.patch.name).toBe('Test Patch');
    expect(plan.patch.source).toBe('Nord Stage 3 program (.ns3f or .ns3l)');
    expect(plan.patch.notes).toEqual([...MAINSTAGE_GLOBAL_NOTES]);
    expect(plan.layers.map((l) => l.id)).toEqual(['A-organ', 'A-synth']);

    const organ = plan.layers[0];
    expect(organ.title).toBe('Panel A · Organ');
    expect(organ.instrument.name).toBe('Vintage B3');
    expect(organ.keyRanges).toEqual([{ low: 'C-1', high: 'B3' }]);
    expect(organ.level).toBe('0.0 dB');
    expect(organ.transpose).toBe('+14 semitones'); // global +2 and +1 octave
    expect(organ.instrument.values).toHaveLength(14); // 9 drawbars + vibrato + 4 percussion settings
    expect(valueOf(organ.instrument, 'Upper Manual 16′')).toBe('8');
    expect(valueOf(organ.instrument, 'Upper Manual 5⅓′')).toBe('0');
    expect(valueOf(organ.instrument, 'Upper Manual 1′')).toBe('8');
    expect(valueOf(organ.instrument, 'Scanner Vibrato')).toBe('C1');
    expect(valueOf(organ.instrument, 'Percussion')).toBe('On');
    expect(valueOf(organ.instrument, 'Percussion Harmonic')).toBe('3rd');
    expect(valueOf(organ.instrument, 'Percussion Decay')).toBe('Fast');
    expect(valueOf(organ.instrument, 'Percussion Volume')).toBe('Soft');

    const synth = plan.layers[1];
    expect(synth.title).toBe('Panel A · Synth');
    expect(synth.instrument.name).toBe('Retro Synth');
    expect(synth.keyRanges).toEqual([{ low: 'C4', high: 'G9' }]);
    expect(synth.level).toBe('0.0 dB');
    expect(synth.transpose).toBe('+2 semitones');
    expect(valueOf(synth.instrument, 'Engine')).toBe('Analog');
    expect(valueOf(synth.instrument, 'Shape 1')).toBe('Sawtooth');
    expect(valueOf(synth.instrument, 'Shape 2')).toBe('Sawtooth');
    expect(valueOf(synth.instrument, 'Semitones')).toBe('+7');
    expect(valueOf(synth.instrument, 'Filter Type')).toBe('LP Lush (4-pole)');
    expect(valueOf(synth.instrument, 'Polyphony')).toBe('Mono');
    expect(synth.arpeggiator?.name).toBe('Arpeggiator');
    expect(valueOf(synth.arpeggiator!, 'Direction')).toBe('Up/Down');
    expect(valueOf(synth.arpeggiator!, 'Octaves')).toBe('2 Octaves');
  });

  it('maps each switched-on effect to a MainStage plug-in on the right channel strip', () => {
    const plan = mainStageProgramPlan(fullProgram());
    expect(plan.effects.map((e) => e.id)).toEqual([
      'A-rotary', 'A-effect-1', 'A-effect-2', 'A-delay', 'A-amp-eq', 'A-comp', 'A-reverb',
    ]);
    const fx = Object.fromEntries(plan.effects.map((e) => [e.id, e]));

    expect(fx['A-rotary'].host).toBe('A-organ');
    expect(fx['A-rotary'].plugin.name).toBe('Rotor Cabinet');
    expect(valueOf(fx['A-rotary'].plugin, 'Rotation')).toBe('Fast');

    expect(fx['A-effect-1'].host).toBe('A-synth');
    expect(fx['A-effect-1'].title).toBe('Panel A · Synth · Effect 1 (Tremolo)');
    expect(fx['A-effect-1'].plugin.name).toBe('Tremolo');
    expect(valueOf(fx['A-effect-1'].plugin, 'Sync')).toBe('On');
    expect(valueOf(fx['A-effect-1'].plugin, 'Rate')).toBe('1/2T');
    expect(valueOf(fx['A-effect-1'].plugin, 'Depth')).toBe('50%');

    expect(fx['A-effect-2'].host).toBe('A-organ');
    expect(fx['A-effect-2'].plugin.name).toBe('Chorus');
    expect(valueOf(fx['A-effect-2'].plugin, 'Intensity')).toBe('50%');

    expect(fx['A-delay'].host).toBe('A-synth');
    expect(fx['A-delay'].plugin.name).toBe('Stereo Delay'); // ping pong forces Stereo Delay
    expect(valueOf(fx['A-delay'].plugin, 'Tempo Sync')).toBe('On');
    expect(valueOf(fx['A-delay'].plugin, 'Note')).toBe('1/4');
    expect(valueOf(fx['A-delay'].plugin, 'Feedback')).toBe('50% (Nord 5.0 of 10)');
    expect(valueOf(fx['A-delay'].plugin, 'Mix')).toBe('50% (Nord 5.0 of 10)');
    expect(valueOf(fx['A-delay'].plugin, 'Routing')).toBe('Ping Pong L/R');
    expect(valueOf(fx['A-delay'].plugin, 'High Cut')).toBe('set by ear (Nord filter LP)');

    expect(fx['A-amp-eq'].host).toBe('A-organ');
    expect(fx['A-amp-eq'].plugin.name).toBe('Amp Designer');
    expect(valueOf(fx['A-amp-eq'].plugin, 'Model')).toBe('Silver Panel Combo');
    expect(valueOf(fx['A-amp-eq'].plugin, 'Gain')).toBe('50% (Nord 5.0 of 10)');
    expect(valueOf(fx['A-amp-eq'].plugin, 'Bass')).toBe('-2.0 dB');
    expect(valueOf(fx['A-amp-eq'].plugin, 'Mids')).toBe('0.0 dB');
    expect(valueOf(fx['A-amp-eq'].plugin, 'Treble')).toBe('+3.0 dB');
    expect(fx['A-amp-eq'].plugin.note).toContain('200 Hz');

    // Comp and Reverb have no source selector, so they go on the panel's Aux strip.
    expect(fx['A-comp'].host).toBe('aux-A');
    expect(fx['A-comp'].plugin.name).toBe('Compressor');
    expect(valueOf(fx['A-comp'].plugin, 'Attack')).toBe('short (fast response)');
    expect(valueOf(fx['A-comp'].plugin, 'Release')).toBe('short (fast response)');
    expect(valueOf(fx['A-comp'].plugin, 'Response')).toBeUndefined();

    expect(fx['A-reverb'].host).toBe('aux-A');
    expect(fx['A-reverb'].plugin.name).toBe('ChromaVerb');
    expect(valueOf(fx['A-reverb'].plugin, 'Room Type')).toBe('Concert Hall');
    expect(valueOf(fx['A-reverb'].plugin, 'Dry')).toBe('100%');
    expect(valueOf(fx['A-reverb'].plugin, 'Wet')).toBe('39%');
    expect(fx['A-reverb'].plugin.note).toContain('Damping EQ');
  });

  it('reports carried, close and pick notes for the full program', () => {
    const plan = mainStageProgramPlan(fullProgram());
    const groups = (group: string) => plan.notes.filter((n) => n.group === group).map((n) => n.field);
    expect(groups('carried')).toEqual(['Organ drawbars', 'Organ percussion', 'Organ vibrato/chorus', 'Synth oscillator', 'Split']);
    expect(groups('close')).toEqual([
      'Organ tone', 'Synth filter', 'Synth envelopes', 'Synth LFO', 'Synth voice',
      'Rotary', 'Effect 1 (Tremolo)', 'Effect 2 (Chorus 1)', 'Delay', 'Amp/EQ', 'Comp', 'Reverb', 'Split crossfade',
    ]);
    expect(groups('pick')).toEqual(['Synth arpeggiator']);
    expect(groups('dropped')).toEqual([]);
    expect(fields(plan)).not.toContain('Morphs');
  });

  it('drops an effect whose source engine is off, mutes an Off level, and lists morph targets', () => {
    const bytes = ns3SynthFile({
      'common.slotEnable': 1,
      'organA.enable': 1,
      'organA.model': 1, // Vox
      'organA.level': 0, // Off
      'pianoA.enable': 0,
      'synthCommonA.enable': 0,
      'effectsA.fx1Enable': 1,
      'effectsA.fx1Src': 2, // Synth, which is off
      'effectsA.rvbEnable': 1,
      'effectsA.rvbType': 0,
      'effectsA.rvbAmt': 64,
      'common.leslieSpeed.morphWheel': 2,
      'effectsA.fx1Amt.morphAfterTouch': 40,
    });
    const plan = mainStageProgramPlan(bytes, { name: 'Quiet Vox' });
    expect(plan.layers).toHaveLength(1);
    const organ = plan.layers[0];
    expect(organ.instrument.name).toBe('Vintage B3');
    expect(organ.level).toBe('Off');
    expect(organ.keyRanges).toEqual([]);
    expect(organ.transpose).toBe('0 semitones');
    expect(valueOf(organ.instrument, 'Vintage B3 drawbars (left to right)')).toMatch(/^1: \d/);
    expect(valueOf(organ.instrument, 'Scanner Vibrato')).toBeUndefined();
    expect(valueOf(organ.instrument, 'Vibrato / Chorus')).toBeDefined();
    expect(plan.effects.map((e) => e.id)).toEqual(['A-reverb']);
    expect(plan.effects[0].host).toBe('aux-A');

    const dropped = plan.notes.filter((n) => n.group === 'dropped');
    expect(dropped).toHaveLength(1);
    expect(dropped[0].field).toBe('Effect 1');
    expect(dropped[0].text).toContain('no Synth sound');
    expect(plan.notes.some((n) => n.group === 'pick' && n.field === 'Organ' && n.text.includes('Vox'))).toBe(true);
    const morph = plan.notes.find((n) => n.group === 'pick' && n.field === 'Morphs');
    expect(morph?.text).toContain('Mod Wheel → Rotary Speed');
    expect(morph?.text).toContain('After Touch → Panel A · Effect 1 Amount');
  });

  it('maps the Amp/EQ filter mode to Channel EQ and an analog delay to Tape Delay', () => {
    const bytes = ns3SynthFile({
      'common.slotEnable': 1,
      'organA.enable': 0,
      'pianoA.enable': 0,
      'synthCommonA.enable': 1,
      'synthCommonA.level': 127,
      'synthCommonA.kbZone': 9,
      'synthA.oscBank': 0,
      'synthA.oscConf': 0,
      'synthA.oscWave': 2,
      'effectsA.ampEnable': 1,
      'effectsA.ampSrc': 2,
      'effectsA.ampType': 4, // LP24 filter mode
      'effectsA.ampDrive': 0,
      'effectsA.ampMidFreq': 127, // 8.0 kHz
      'effectsA.ampMid': 60, // resonance → 9.4
      'effectsA.ampBass': 60, // dry/wet → 9.4
      'effectsA.dlyEnable': 1,
      'effectsA.dlySrc': 2,
      'effectsA.dlyMode': 1, // analog
      'effectsA.dlyPingPong': 0,
      'effectsA.dlyClkEnable': 0,
      'effectsA.dlyRateClkDiv': 0, // 1500 ms
      'effectsA.dlyFeedback': 64,
      'effectsA.dlyMix': 64,
      'effectsA.dlyFltType': 0, // Bypass
    });
    const plan = mainStageProgramPlan(bytes);
    const fx = Object.fromEntries(plan.effects.map((e) => [e.id, e]));

    expect(fx['A-amp-eq'].plugin.name).toBe('Channel EQ');
    expect(fx['A-amp-eq'].title).toBe('Panel A · Synth · Amp/EQ (LP24)');
    expect(valueOf(fx['A-amp-eq'].plugin, 'Band 8 Low Pass')).toBe('On');
    expect(valueOf(fx['A-amp-eq'].plugin, 'Frequency')).toBe('8.0 kHz');
    expect(valueOf(fx['A-amp-eq'].plugin, 'Slope')).toBe('24 dB/octave');
    expect(valueOf(fx['A-amp-eq'].plugin, 'Q')).toBe('set by ear for Nord resonance 9.4 of 10');
    expect(valueOf(fx['A-amp-eq'].plugin, 'Resonance')).toBeUndefined();
    expect(plan.notes.some((n) => n.group === 'close' && n.field === 'Amp/EQ (filter)')).toBe(true);

    expect(fx['A-delay'].plugin.name).toBe('Tape Delay');
    expect(valueOf(fx['A-delay'].plugin, 'Delay Time')).toBe('1.50 s');
    expect(valueOf(fx['A-delay'].plugin, 'High Cut')).toBe('20 kHz (off)');
    expect(valueOf(fx['A-delay'].plugin, 'Low Cut')).toBe('20 Hz (off)');
    expect(valueOf(fx['A-delay'].plugin, 'Routing')).toBeUndefined();
  });
});

describe('MainStage synth mapping', () => {
  it('maps Classic dual-oscillator modes to Retro Synth Analog', () => {
    const { layer, plan } = synthPlan({ 'synthA.oscConf': 1, 'synthA.dualOscDetune': 19 });
    expect(layer.instrument.name).toBe('Retro Synth');
    expect(valueOf(layer.instrument, 'Engine')).toBe('Analog');
    expect(valueOf(layer.instrument, 'Shape 1')).toBe('Sawtooth');
    expect(valueOf(layer.instrument, 'Shape 2')).toBe('Sawtooth');
    expect(valueOf(layer.instrument, 'Semitones')).toBe('+7');
    expect(valueOf(layer.instrument, 'Mix')).toBe('50% (set to taste)');
    expect(plan.notes.some((n) => n.group === 'carried' && n.field === 'Synth oscillator')).toBe(true);

    const sub = synthPlan({ 'synthA.oscConf': 1, 'synthA.dualOscDetune': 0 }).layer;
    expect(valueOf(sub.instrument, 'Semitones')).toBe('-12');

    const detune = synthPlan({ 'synthA.oscConf': 4, 'synthA.dualOscDetune': 12 }).layer;
    expect(valueOf(detune.instrument, 'Cents')).toMatch(/add cents/);
    expect(valueOf(detune.instrument, 'Voice Detune')).toBeUndefined();
  });

  it('maps sync, FM and ring-mod configurations', () => {
    const sync = synthPlan({ 'synthA.oscConf': 3 }).layer;
    expect(valueOf(sync.instrument, 'Engine')).toBe('Sync');
    expect(valueOf(sync.instrument, 'Sync')).toMatch(/raise until/);
    expect(valueOf(sync.instrument, 'Semitones')).toBe('0');

    const fm = synthPlan({ 'synthA.oscConf': 12 }).layer;
    expect(valueOf(fm.instrument, 'Engine')).toBe('FM');
    expect(fm.instrument.values.filter((v) => v.control === 'Engine')).toHaveLength(1);

    const ring = synthPlan({ 'synthA.oscConf': 14 });
    expect(ring.layer.instrument.values.filter((v) => v.control === 'Engine')).toHaveLength(1);
    expect(ring.plan.notes.some((n) => n.group === 'pick' && n.field === 'Synth oscillator' && n.text.includes('ring modulation'))).toBe(true);
  });

  it('maps the Wave bank to the Wavetable engine and the Super bank to Analog with voice stacking', () => {
    const wave = synthPlan({ 'synthA.oscBank': 1, 'synthA.oscWave': 23 });
    expect(wave.layer.instrument.name).toBe('Retro Synth');
    expect(valueOf(wave.layer.instrument, 'Engine')).toBe('Wavetable');
    expect(valueOf(wave.layer.instrument, 'Shape 1')).toBe('nearest wavetable to Nord "Wave Saw Random"');
    expect(wave.plan.notes.some((n) => n.group === 'close' && n.field === 'Synth oscillator')).toBe(true);

    const sup = synthPlan({ 'synthA.oscBank': 3, 'synthA.oscWave': 0 });
    expect(valueOf(sup.layer.instrument, 'Engine')).toBe('Analog');
    expect(valueOf(sup.layer.instrument, 'Shape 1')).toBe('Sawtooth');
    expect(sup.layer.instrument.values.filter((v) => v.control === 'Voice Stacking')).toEqual([{ control: 'Voice Stacking', value: 'On' }]);
    expect(valueOf(sup.layer.instrument, 'Voice Detune')).toMatch(/add detune/);
    expect(sup.layer.instrument.values.some((v) => v.control === 'Unison')).toBe(false);
    expect(sup.plan.notes.some((n) => n.group === 'close' && n.text.includes('Super Wave Saw'))).toBe(true);
  });

  it('maps the Formant bank to an Alchemy pick', () => {
    const { layer, plan } = synthPlan({ 'synthA.oscBank': 2, 'synthA.oscWave': 0 });
    expect(layer.instrument.name).toBe('Alchemy');
    expect(layer.instrument.preset).toBeUndefined();
    expect(plan.notes.some((n) => n.group === 'pick' && n.text.includes('Formant Wave Aaa'))).toBe(true);
  });

  it('maps the Sample bank to Sampler, looking up the Nord sample name when it is known', () => {
    const unknown = synthPlan({ 'synthA.oscBank': 4, 'synthA.smpNameHash': 4242 });
    expect(unknown.layer.instrument.name).toBe('Sampler');
    expect(unknown.layer.instrument.preset).toBeUndefined();
    expect(unknown.plan.notes.some((n) => n.group === 'pick' && n.field === 'Synth sample')).toBe(true);

    const named = synthPlan({ 'synthA.oscBank': 4, 'synthA.smpNameHash': 4242 }, {
      sampleName: (id) => (id === 4242 ? 'Silver Grand' : undefined),
    });
    expect(named.layer.instrument.name).toBe('Sampler');
    expect(named.layer.instrument.preset).toBe('Nord sample: Silver Grand');
    expect(named.plan.notes.some((n) => n.group === 'pick' && n.field === 'Synth sample' && n.text.includes('Silver Grand'))).toBe(true);
  });

  it('maps LP+HP to the HP filter and keeps the low-pass cutoff in the note', () => {
    const { layer, plan } = synthPlan({ 'synthA.fltType': 3, 'synthA.fltFreq': 64, 'synthA.fltRes': 127 });
    expect(valueOf(layer.instrument, 'Filter Type')).toBe('HP Sharp (nearest; Nord runs LP and HP together)');
    expect(valueOf(layer.instrument, 'Cutoff')).toBeTruthy();
    expect(valueOf(layer.instrument, 'Resonance')).toBeUndefined();
    expect(plan.notes.some((n) => n.group === 'close' && n.field === 'Synth filter' && n.text.includes('LP+HP'))).toBe(true);
  });

  it('keeps synth octave shift and global transpose in the channel-strip transpose', () => {
    const { layer } = synthPlan({ 'synthCommonA.octaveShift': -1, 'common.transposeEnable': 1, 'common.transposeValue': 3 });
    expect(layer.transpose).toBe('-9 semitones');
  });
});

describe('MainStage piano and organ mapping', () => {
  it('maps a Nord piano layer to the nearest piano instrument as a pick', () => {
    const bytes = ns3SynthFile({
      'common.slotEnable': 1,
      'organA.enable': 0,
      'pianoA.enable': 1,
      'pianoA.bank': 0, // Grand
      'pianoA.level': 127,
      'pianoA.kbZone': 9,
      'pianoA.nameHash': 77,
      'pianoA.variation': 2,
      'synthCommonA.enable': 0,
    });
    const plan = mainStageProgramPlan(bytes, { sampleName: (id, variation) => (id === 77 && variation === 2 ? 'Silver Grand' : undefined) });
    const piano = plan.layers[0];
    expect(piano.id).toBe('A-piano');
    expect(piano.title).toBe('Panel A · Piano');
    expect(piano.instrument.name).toBe('Studio Piano');
    expect(piano.instrument.preset).toBe('Concert Grand');
    expect(plan.notes.some((n) => n.group === 'pick' && n.field === 'Piano sound' && n.text.includes('Silver Grand'))).toBe(true);
    expect(plan.notes.some((n) => n.group === 'close' && n.field === 'Piano timbre')).toBe(true);
  });

  it('maps Electric and Clav pianos to their MainStage instruments', () => {
    const electric = mainStageProgramPlan(ns3SynthFile({
      'common.slotEnable': 1, 'pianoA.enable': 1, 'pianoA.bank': 2, 'pianoA.kbZone': 9, 'organA.enable': 0, 'synthCommonA.enable': 0,
    }));
    expect(electric.layers[0].instrument.name).toBe('Vintage Electric Piano');

    const clav = mainStageProgramPlan(ns3SynthFile({
      'common.slotEnable': 1, 'pianoA.enable': 1, 'pianoA.bank': 3, 'pianoA.kbZone': 9, 'organA.enable': 0, 'synthCommonA.enable': 0,
    }));
    expect(clav.layers[0].instrument.name).toBe('Vintage Clav');

    const digital = mainStageProgramPlan(ns3SynthFile({
      'common.slotEnable': 1, 'pianoA.enable': 1, 'pianoA.bank': 4, 'pianoA.kbZone': 9, 'organA.enable': 0, 'synthCommonA.enable': 0,
    }));
    expect(digital.layers[0].instrument.name).toBe('Alchemy');
    expect(digital.layers[0].instrument.preset).toBeUndefined();
    expect(digital.notes.some((n) => n.group === 'pick' && n.text.includes('Digital'))).toBe(true);
  });

  it('maps a combo organ to Vintage B3 as a pick and a pipe organ to Alchemy', () => {
    const vox = mainStageProgramPlan(ns3SynthFile({
      'common.slotEnable': 1, 'organA.enable': 1, 'organA.model': 1, 'organA.kbZone': 9, 'organA.level': 127, 'pianoA.enable': 0, 'synthCommonA.enable': 0,
    }));
    expect(vox.layers[0].instrument.name).toBe('Vintage B3');
    expect(valueOf(vox.layers[0].instrument, 'Percussion')).toBeUndefined();
    expect(valueOf(vox.layers[0].instrument, 'Scanner Vibrato')).toBeUndefined();
    expect(valueOf(vox.layers[0].instrument, 'Vintage B3 drawbars (left to right)')).toMatch(/^1: \d/);
    expect(vox.notes.some((n) => n.group === 'pick' && n.field === 'Organ' && n.text.includes('combo organ'))).toBe(true);

    const pipe = mainStageProgramPlan(ns3SynthFile({
      'common.slotEnable': 1, 'organA.enable': 1, 'organA.model': 3, 'organA.kbZone': 9, 'organA.level': 127, 'pianoA.enable': 0, 'synthCommonA.enable': 0,
    }));
    expect(pipe.layers[0].instrument.name).toBe('Alchemy');
    expect(pipe.notes.some((n) => n.group === 'pick' && n.text.includes('Pipe 1'))).toBe(true);
  });

  it('builds a plan for both panels when slots A and B are on', () => {
    const bytes = ns3SynthFile({
      'common.slotEnable': 3,
      'organA.enable': 1, 'organA.model': 0, 'organA.kbZone': 9, 'organA.level': 127, 'pianoA.enable': 0, 'synthCommonA.enable': 0,
      'organB.enable': 0, 'pianoB.enable': 1, 'pianoB.bank': 1, 'pianoB.kbZone': 9, 'pianoB.level': 127, 'synthCommonB.enable': 0,
    });
    const plan = mainStageProgramPlan(bytes);
    expect(plan.layers.map((l) => [l.id, l.title])).toEqual([
      ['A-organ', 'Panel A · Organ'],
      ['B-piano', 'Panel B · Piano'],
    ]);
    // Reverb is on by default in a firmware-default program, so it appears per panel on its own Aux strip.
    const auxHosts = new Set(plan.effects.filter((e) => e.host.startsWith('aux-')).map((e) => e.host));
    for (const host of auxHosts) expect(['aux-A', 'aux-B']).toContain(host);
  });
});

describe('MainStage synth preset plan', () => {
  it('maps a Stage 3 synth preset to one synth channel strip', () => {
    const bytes = ns3SynthPresetFile(ns3SynthFile({
      'synthA.oscBank': 0,
      'synthA.oscWave': 2, // Saw
      'synthA.oscConf': 0, // None
      'synthA.dualOscDetune': 12,
    }));
    const plan = mainStagePresetPlan(bytes, { name: 'Lead Synth' });
    expect(plan.patch.name).toBe('Lead Synth');
    expect(plan.patch.source).toBe('Nord Stage 3 synth preset (.ns3y)');
    expect(plan.layers).toHaveLength(1);
    expect(plan.layers[0].id).toBe('preset-synth');
    expect(plan.layers[0].panel).toBe('preset');
    expect(plan.layers[0].keyRanges).toEqual([]);
    expect(plan.layers[0].instrument.name).toBe('Retro Synth');
    expect(valueOf(plan.layers[0].instrument, 'Engine')).toBe('Analog');
    expect(valueOf(plan.layers[0].instrument, 'Shape 1')).toBe('Sawtooth');
    expect(valueOf(plan.layers[0].instrument, 'Mix')).toBe('Shape 1 only');
    expect(plan.effects).toEqual([]);
    expect(plan.notes.some((n) => n.group === 'close' && n.field === 'Program settings')).toBe(true);
    expect(plan.notes.some((n) => n.group === 'carried' && n.field === 'Synth oscillator')).toBe(true);
    expect(plan.patch.notes.some((n) => n.includes('synth settings'))).toBe(true);
  });

  it('maps a sample-based preset to Sampler with the Nord sample name', () => {
    const bytes = ns3SynthPresetFile(ns3SynthFile({ 'synthA.oscBank': 4, 'synthA.smpNameHash': 99 }));
    const plan = mainStagePresetPlan(bytes, { name: 'Sample Pad', sampleName: () => 'Warm Pad' });
    expect(plan.layers[0].instrument.name).toBe('Sampler');
    expect(plan.layers[0].instrument.preset).toBe('Nord sample: Warm Pad');
    expect(plan.notes.some((n) => n.group === 'pick' && n.field === 'Synth sample' && n.text.includes('Warm Pad'))).toBe(true);
  });

  it('refuses bytes that are not a readable Stage 3 preset or program', () => {
    expect(() => mainStagePresetPlan(new Uint8Array(8))).toThrow(/could not be read/);
    expect(() => mainStageProgramPlan(new Uint8Array(8))).toThrow(/could not be read/);
  });
});

describe('MainStage kit and build sheet', () => {
  it('packs README.md and a plan JSON into a stored zip', () => {
    const kit = convertNs3ProgramToMainStage(fullProgram(), { name: 'Sunday Lead' });
    expect(kit.suggestedFilename).toBe('Sunday Lead - MainStage.zip');
    expect(kit.files.map((f) => f.path)).toEqual(['README.md', 'Sunday Lead.mainstage.json']);

    const readme = decode(kit.files[0].bytes);
    expect(readme).toContain('# Sunday Lead — MainStage kit');
    expect(readme).toContain('Built from: **Nord Stage 3 program (.ns3f or .ns3l)**.');
    expect(readme).toContain('## Quick start');
    expect(readme).toContain('## Channel strips');
    expect(readme).toContain('### 1. Panel A · Organ — Vintage B3');
    expect(readme).toContain('| Upper Manual 16′ | 8 |');
    expect(readme).toContain('| Upper Manual 5⅓′ | 0 |');
    expect(readme).toContain('**Key range:** C-1–B3');
    expect(readme).toContain('**Transpose:** +14 semitones');
    expect(readme).toContain('### 2. Panel A · Synth — Retro Synth');
    expect(readme).toContain('**Arpeggiator:**');
    expect(readme).toContain('## Effects');
    expect(readme).toContain('### Panel A · Organ · Rotary — Rotor Cabinet');
    expect(readme).toContain('### Panel A · Synth · Effect 1 (Tremolo) — Tremolo');
    expect(readme).toContain('### Aux A · Comp — Compressor');
    expect(readme).toContain('### Aux A · Reverb (Hall 1) — ChromaVerb');
    expect(readme).toContain('| Model | Silver Panel Combo |');
    expect(readme).toContain('| Dry | 100% |');
    expect(readme).toContain('### Carried over');
    expect(readme).toContain('### Close match');
    expect(readme).toContain('### Pick in MainStage');
    expect(readme).toContain('## Limits');
    expect(readme).toContain('No Nord factory audio is in this kit.');

    const json = JSON.parse(decode(kit.files[1].bytes)) as MainStagePlan;
    expect(json.schema).toBe('opennord-mainstage/1');
    expect(json.patch.name).toBe('Sunday Lead');
    expect(json.layers).toHaveLength(2);
    expect(json.effects).toHaveLength(7);

    const entries = unzipSync(kit.zip);
    expect(Object.keys(entries).sort()).toEqual(['README.md', 'Sunday Lead.mainstage.json']);
    expect(decode(entries['README.md'])).toBe(readme);
    expect(JSON.parse(decode(entries['Sunday Lead.mainstage.json'])).schema).toBe('opennord-mainstage/1');
  });

  it('packs exactly the build sheet and plan files, with no audio', () => {
    const kit = buildMainStageKit(mainStageProgramPlan(fullProgram(), { name: 'Plain Kit' }));
    expect(kit.files.map((f) => f.path)).toEqual(['README.md', 'Plain Kit.mainstage.json']);
    expect(Object.keys(unzipSync(kit.zip)).sort()).toEqual(['Plain Kit.mainstage.json', 'README.md']);
  });

  it('writes the preset sheet and sanitizes the file name', () => {
    const bytes = ns3SynthPresetFile(ns3SynthFile({ 'synthA.oscConf': 0, 'synthA.oscWave': 2 }));
    const kit = convertNs3PresetToMainStage(bytes, { name: 'Pad/Lead' });
    expect(kit.suggestedFilename).toBe('Pad_Lead - MainStage.zip');
    const readme = decode(kit.files[0].bytes);
    expect(readme).toContain('# Pad/Lead — MainStage kit');
    expect(readme).toContain('Built from: **Nord Stage 3 synth preset (.ns3y)**.');
    expect(readme).toContain('## Effects');
    expect(readme).toContain('No effect is switched on in this program.');
    expect(readme).toContain('### 1. Synth — Retro Synth');
    expect(readme).toContain('**Key range:** Whole keyboard');
    expect(readme).toContain('- **Program settings:**');
    const entries = unzipSync(kit.zip);
    expect(Object.keys(entries).sort()).toEqual(['Pad_Lead.mainstage.json', 'README.md']);
  });

  it('shows amounts as percentages of the Nord 0–10 knob, and Nord pitch as semitones', () => {
    expect(amountPercent('5.0')).toBe('50%');
    expect(amountPercent('0.0')).toBe('0%');
    expect(amountPercent('10.0')).toBe('100%');
    expect(amountPercent('')).toBe('set by ear');
    expect(amountPercent('odd')).toBe('set by ear');
    expect(semitonesOf('Sub')).toBe('-12');
    expect(semitonesOf('+7 semi')).toBe('+7');
    expect(semitonesOf('0 semi')).toBe('0');
    expect(semitonesOf('-5 semi')).toBe('-5');
  });

  it('keeps a program name from the file when no name is given', () => {
    const plan = mainStageProgramPlan(fullProgram());
    expect(plan.patch.name).toBe('Nord Program');
    const named = mainStageProgramPlan(fullProgram(), { name: 'My Patch' });
    expect(named.patch.name).toBe('My Patch');
    expect(named.patch.notes).toContain('This kit has not been tried in MainStage by OpenNord. Check each step by ear.');
  });

  it('reads morph targets into readable labels', () => {
    expect(morphTargetLabel('effectsA.fx1Amt.morphWheel')).toBe('Panel A · Effect 1 Amount');
    expect(morphTargetLabel('organB.level.morphAfterTouch')).toBe('Panel B · Organ Level');
    expect(morphTargetLabel('synthA.fltFreq.morphCtrlPedal')).toBe('Panel A · Synth Filter Cutoff');
    expect(morphTargetLabel('common.leslieSpeed.morphWheel')).toBe('Rotary Speed');
    expect(morphTargetLabel('common.leslieDrv.morphCtrlPedal')).toBe('Rotary Drive');
    expect(morphTargetLabel('organPresetIA.db1.morphWheel')).toBe('Drawbar 1');
    expect(morphTargetList({
      'effectsA.fx1Amt.morphWheel': -40,
      'common.leslieSpeed.morphCtrlPedal': 0, // zero delta is not a target
      'pianoA.level.morphAfterTouch': 12,
    })).toEqual(['Mod Wheel → Panel A · Effect 1 Amount', 'After Touch → Panel A · Piano Level']);
  });
});
