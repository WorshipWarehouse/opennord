/**
 * Build sheet: a Nord → MainStage plan written as Markdown a musician can
 * follow in MainStage, with a table of control values for every instrument and
 * effect, the channel strip settings, and the conversion report.
 */
import { keyRangeText } from './keys';
import { GROUP_TITLE, type MainStageEffect, type MainStageLayer, type MainStageNote, type MainStagePlugin, type MainStagePlan } from './types';

/** A table cell: single line, pipes escaped. */
function cell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ').trim() || '—';
}

function pluginBlock(plugin: MainStagePlugin, label = 'Plug-in'): string[] {
  const out: string[] = [`**${label}:** ${plugin.name}`];
  if (plugin.preset) out.push('', `**Preset:** ${plugin.preset}`);
  if (plugin.values.length > 0) {
    out.push('', '| Control | Set to |', '| --- | --- |');
    for (const v of plugin.values) out.push(`| ${cell(v.control)} | ${cell(v.value)} |`);
  }
  if (plugin.note) out.push('', `_${plugin.note}_`);
  return out;
}

function layerBlock(layer: MainStageLayer, index: number): string[] {
  const out: string[] = [`### ${index + 1}. ${layer.title} — ${layer.instrument.name}`];
  out.push('', `**Channel strip:** Software Instrument — ${layer.title}`);
  out.push('', `**Key range:** ${keyRangeText(layer.keyRanges)}`);
  out.push('', `**Level (fader):** ${layer.level === 'Off' ? 'Off — mute the channel strip or set the fader to −∞' : layer.level}`);
  out.push('', `**Transpose:** ${layer.transpose}`);
  out.push('', ...pluginBlock(layer.instrument, 'Instrument'));
  if (layer.arpeggiator) {
    out.push('', '**Arpeggiator:**', '');
    const arp = layer.arpeggiator;
    out.push(`Insert the **${arp.name}** MIDI plug-in above the instrument.`, '', '| Control | Set to |', '| --- | --- |');
    for (const v of arp.values) out.push(`| ${cell(v.control)} | ${cell(v.value)} |`);
    if (arp.note) out.push('', `_${arp.note}_`);
  }
  return out;
}

function effectBlock(effect: MainStageEffect): string[] {
  const out: string[] = [`### ${effect.title} — ${effect.plugin.name}`];
  out.push('', `**Channel strip:** ${effect.hostLabel}`);
  out.push('', ...pluginBlock(effect.plugin));
  return out;
}

function noteGroups(notes: MainStageNote[]): string[] {
  const out: string[] = [];
  for (const group of ['carried', 'close', 'pick', 'dropped'] as const) {
    const items = notes.filter((n) => n.group === group);
    if (items.length === 0) continue;
    out.push(`### ${GROUP_TITLE[group]}`, '');
    for (const n of items) out.push(`- **${n.field}:** ${n.text}`);
    out.push('');
  }
  if (out.length > 0) out.pop();
  return out;
}

/** Render a MainStage plan as the README of its kit. */
export function renderMainStageSheet(plan: MainStagePlan): string {
  const out: string[] = [];
  out.push(`# ${plan.patch.name} — MainStage kit`, '');
  out.push(`Built from: **${plan.patch.source}**.`, '');
  out.push('MainStage cannot open Nord files. This sheet lists the MainStage channel strips, plug-ins and values to rebuild the patch in MainStage. Work through it from top to bottom, then check each sound by ear.', '');

  out.push('## Quick start', '');
  out.push('1. Open your MainStage concert and add a Patch (or use the Patch you want to replace).', '');
  out.push('2. Add one Software Instrument channel strip for each channel strip in the next section. Load the named instrument and dial in the values in its table.', '');
  out.push('3. Set each channel strip\'s key range, level, transpose and arpeggiator from its entry.', '');
  out.push('4. For each effect in the Effects section, insert the named plug-in on the listed channel strip (an **Aux** channel strip takes a bus send from the panel\'s instrument strips) and dial in the values.', '');
  out.push('5. Play the patch and adjust the settings marked _Close match_ by ear. The Conversion report shows what was exact, close, a pick, or left out.', '');

  out.push('## Channel strips', '');
  if (plan.layers.length === 0) {
    out.push('No engine is switched on, so there are no channel strips to build.', '');
  } else {
    plan.layers.forEach((layer, i) => {
      out.push(...layerBlock(layer, i), '');
    });
  }

  out.push('## Effects', '');
  if (plan.effects.length === 0) {
    out.push('No effect is switched on in this program.', '');
  } else {
    for (const effect of plan.effects) out.push(...effectBlock(effect), '');
  }

  out.push('## Conversion report', '');
  const groups = noteGroups(plan.notes);
  if (groups.length === 0) out.push('No notes.', '');
  else out.push(...groups, '');

  out.push('## Limits', '');
  for (const n of plan.patch.notes) out.push(`- ${n}`);
  out.push('');

  return out.join('\n');
}
