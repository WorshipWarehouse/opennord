/**
 * The shapes a Nord → MainStage conversion plan uses. MainStage has no way to
 * import Nord settings, so a conversion is a kit: a step-by-step build sheet
 * (sheet.ts) and a machine-readable plan (this shape). Everything here is plain
 * data.
 */

/** How faithfully a Nord setting carries over, in the order the report shows them. */
export type MainStageGroup = 'carried' | 'close' | 'pick' | 'dropped';

/** One MainStage control and the value to dial in. */
export interface MainStageValue {
  control: string;
  value: string;
}

/** A MainStage plug-in to load, with the values to set on it. */
export interface MainStagePlugin {
  /** MainStage plug-in name, e.g. "Retro Synth", "Vintage B3", "Rotor Cabinet". */
  name: string;
  /** A preset or instrument to pick first, when there is one. */
  preset?: string;
  values: MainStageValue[];
  note?: string;
}

/** A key range on the keyboard, inclusive, as note names (C4 = middle C). */
export interface MainStageKeyRange {
  low: string;
  high: string;
}

/** One MainStage software-instrument channel strip. */
export interface MainStageLayer {
  /** Stable id, e.g. "A-organ". */
  id: string;
  panel: 'A' | 'B' | 'preset';
  engine: 'organ' | 'piano' | 'synth';
  /** Musician-facing name, e.g. "Panel A · Organ". */
  title: string;
  instrument: MainStagePlugin;
  /** Key ranges from the Nord split and the layer's keyboard zone; empty = whole keyboard. */
  keyRanges: MainStageKeyRange[];
  /** Fader level from the Nord's dB display; "Off" means muted. */
  level: string;
  /** Channel-strip transpose, from the program transpose and the engine octave shift. */
  transpose: string;
  /** Arpeggiator MIDI plug-in to place above the instrument, when the Nord arpeggiator is on. */
  arpeggiator?: MainStagePlugin;
}

/** One MainStage audio effect to insert, and where it goes. */
export interface MainStageEffect {
  id: string;
  title: string;
  /** Layer id the effect goes on, or "aux-A" / "aux-B" for a panel-wide effect. */
  host: string;
  hostLabel: string;
  plugin: MainStagePlugin;
}

/** One line of the musician-facing report. */
export interface MainStageNote {
  group: MainStageGroup;
  field: string;
  text: string;
}

/** A complete conversion plan for one Nord program or synth preset. */
export interface MainStagePlan {
  schema: 'opennord-mainstage/1';
  patch: {
    name: string;
    source: string;
    /** Limits and one-time caveats. */
    notes: string[];
  };
  layers: MainStageLayer[];
  effects: MainStageEffect[];
  notes: MainStageNote[];
}

export const GROUP_TITLE: Record<MainStageGroup, string> = {
  carried: 'Carried over',
  close: 'Close match',
  pick: 'Pick in MainStage',
  dropped: "Doesn't carry over",
};
