/**
 * MainStage kit assembly: the zip a musician downloads for one Nord program or
 * synth preset. It holds a README.md build sheet (sheet.ts) and a
 * `.mainstage.json` plan. The zip uses the app's stored zip writer.
 */
import { StoredZipWriter } from '../clavia/backup/stored-zip';
import { safeFilename } from '../ns4/bundle';
import { mainStagePresetPlan, mainStageProgramPlan, type MainStagePlanOptions } from './map-ns3';
import { renderMainStageSheet } from './sheet';
import type { MainStagePlan } from './types';

/** One file in a kit. */
export interface MainStageKitFile {
  path: string;
  bytes: Uint8Array;
}

/** A complete, downloadable MainStage kit. */
export interface MainStageKit {
  plan: MainStagePlan;
  files: MainStageKitFile[];
  zip: Uint8Array;
  suggestedFilename: string;
}

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);

/** Pack a plan's build sheet and plan JSON into a stored zip. */
export function buildMainStageKit(plan: MainStagePlan): MainStageKit {
  const stem = safeFilename(plan.patch.name);
  const files: MainStageKitFile[] = [
    { path: 'README.md', bytes: encode(renderMainStageSheet(plan)) },
    { path: `${stem}.mainstage.json`, bytes: encode(`${JSON.stringify(plan, null, 2)}\n`) },
  ];

  const writer = new StoredZipWriter();
  const parts: Uint8Array[] = [];
  for (const file of files) parts.push(...writer.add(file.path, file.bytes));
  parts.push(...writer.end());
  const size = parts.reduce((n, p) => n + p.length, 0);
  const zip = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    zip.set(part, offset);
    offset += part.length;
  }

  return { plan, files, zip, suggestedFilename: `${stem} - MainStage.zip` };
}

/** Convert Stage 3 program bytes (`.ns3f` / `.ns3l`) into a MainStage kit. */
export function convertNs3ProgramToMainStage(bytes: Uint8Array, opts: MainStagePlanOptions = {}): MainStageKit {
  return buildMainStageKit(mainStageProgramPlan(bytes, opts));
}

/** Convert Stage 3 synth preset bytes (`.ns3y`) into a MainStage kit. */
export function convertNs3PresetToMainStage(bytes: Uint8Array, opts: MainStagePlanOptions = {}): MainStageKit {
  return buildMainStageKit(mainStagePresetPlan(bytes, opts));
}
