import { enumerateFiles, pullFile, type ProgramEntry } from './transfer';
import type { NordSession } from './session';
import type { ModelInfo } from '../clavia/partitions';
import type { PresetKind } from '../clavia/preset-kind';
import { modelPartitionIndex } from './program-partition';

const PRESET_KINDS: PresetKind[] = ['organ-preset', 'piano-preset', 'synth-preset'];

export interface PresetGroup { kind: PresetKind; partition: number; entries: ProgramEntry[] }

/** Enumerate every preset partition the model defines, tagging each group's
 *  kind+partition. Each bank is placed by {@link modelPartitionIndex} (its
 *  hardware-confirmed index, else its offset from Program on the connected
 *  keyboard). Best-effort: a partition that fails (older firmware, absent)
 *  is skipped, not thrown. Recognition only — names/slots, no byte pull.
 *
 *  Each partition keeps only the files of its own preset type (`p.fourcc`: Stage
 *  4 `ns4o`/`ns4n`/`ns4y`, Stage 3 `ns3y`, Stage 2 `ns2s`), so a preset bank
 *  placed from the static order can never list another partition's files when a
 *  firmware version puts it elsewhere. */
export async function enumeratePresets(session: NordSession, model: ModelInfo): Promise<PresetGroup[]> {
  const groups: PresetGroup[] = [];
  for (const p of model.partitions) {
    if (!PRESET_KINDS.includes(p.kind as PresetKind)) continue;
    const partition = modelPartitionIndex(session, model, p);
    if (partition === undefined) continue;
    try {
      const entries = await session.withSession(partition, () => enumerateFiles(session));
      const tag = p.fourcc?.toLowerCase();
      const own = tag ? entries.filter((e) => e.fourcc.toLowerCase() === tag) : entries;
      if (own.length) groups.push({ kind: p.kind as PresetKind, partition, entries: own });
    } catch { /* partition absent/unsupported — skip */ }
  }
  return groups;
}

/** Pull one preset off the board (full CBIN bytes), scoped to its partition. */
export function pullPreset(session: NordSession, entry: ProgramEntry, partition: number): Promise<Uint8Array> {
  return session.withSession(partition, () => pullFile(session, entry));
}
