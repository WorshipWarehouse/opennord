---
title: Convert to MainStage
description: Turn a Nord Stage 3 program or synth preset into a MainStage kit, with the channel strips, plug-ins and values to rebuild the sound.
sidebar:
  order: 11
---

OpenNord can turn a **Stage 3 program** (`.ns3f` or `.ns3l`) or a **Stage 3 synth
preset** (`.ns3y`) into a **MainStage kit**. MainStage cannot open Nord files,
so the kit is a build sheet: it lists the MainStage channel strips, plug-ins and
values you need to rebuild the sound in MainStage, with MainStage effects in
place of the Nord effects.

## Make a kit

1. Open a Stage 3 program in the [Library](/docs/guide/library/), or a Stage 3
   synth preset in [Presets](/docs/guide/pianos-presets/).
2. Press **Convert to MainStage**.
3. Read the report, in four groups:
   - **Carried over**: the same setting exists in MainStage.
   - **Close match**: the nearest MainStage equivalent. Check it by ear.
   - **Pick in MainStage**: choose this one in MainStage yourself.
   - **Doesn't carry over**: left out of the kit.
4. Press **Save**. The kit downloads as a zip file.

## What is in the kit

- **`README.md`**: the build sheet. It lists every channel strip with its key
  range, level, transpose and instrument settings, then every effect and where
  it goes, and ends with the conversion report.
- **`<Name>.mainstage.json`**: the same plan as a file, for tools.

The kit holds no audio. Nord factory piano and sample sounds stay on your
device.

## How the Nord settings map

- **Organ:** a B3 goes to **Vintage B3**, with the nine drawbars on the Upper
  Manual, plus percussion and scanner vibrato/chorus. Vox and Farfisa use
  Vintage B3 as the closest built-in; pipe organs go to **Alchemy**.
- **Piano:** Grand and Upright go to **Studio Piano**, Electric to **Vintage
  Electric Piano**, Clav to **Vintage Clav**, and the Digital and Misc banks to
  **Alchemy**.
- **Synth:** Classic waves, sync, FM and the Wave table bank go to **Retro
  Synth** (Analog, Sync, FM and Wavetable engines), with filter, envelopes, LFO,
  voice mode, glide and vibrato. Super waves use Retro Synth with Voice
  Stacking. Formant waves go to **Alchemy**. Sample waves go to **Sampler**.
- **Arpeggiator:** goes on MainStage's **Arpeggiator** MIDI plug-in above the
  instrument.
- **Effects:**
  - Rotary → **Rotor Cabinet**
  - Panning and Tremolo → **Tremolo**
  - Ring Mod → **Ringshifter**
  - Wah-Wah and Auto-Wah → **Pedalboard**
  - Phaser → **Phaser**, Flanger → **Flanger**, Vibe → **Pedalboard** (The Vibe), Chorus → **Chorus**
  - Delay → **Stereo Delay** (digital and ping-pong) or **Tape Delay** (analog)
  - Amp/EQ → **Amp Designer** (add **Channel EQ** for the swept mid); its LP24/HP24 filter mode → **Channel EQ**
  - Comp → **Compressor**
  - Reverb → **ChromaVerb**
- **Key range, level, transpose:** each layer gets the keys from the Nord split
  and keyboard zone, the fader level from the Nord dB display, and the transpose
  from the program transpose and engine octave shift. Comp and Reverb have no
  source selector, so they go on the panel's **Aux** channel strip. An effect
  whose source engine is off has nothing to process and is left out of the kit.

## What is not 1:1

MainStage's instruments and effects are Apple's own models, so no kit sounds
exactly like the Nord. The kit marks every close match and pick so you know what
to check by ear.

- Nord piano and sample sounds are not included. Pick the nearest MainStage
  preset in the listed instrument, or load your own copy of the sample in
  Sampler.
- LFO amounts are not stored in the Stage 3 synth block, so set them by ear.
- Split crossfades need overlapping key ranges, since MainStage key ranges do
  not fade.
- Morphs (wheel, after touch, control pedal) must be assigned to MainStage
  screen controls by hand.
- The kit has not been tried in MainStage by OpenNord yet. Check each step by
  ear.

For Stage 4 programs, see [Convert to Stage 4](/docs/guide/convert/).
