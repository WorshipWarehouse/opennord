import {
  programPartitionIndex,
  programPartitionStaticIndex,
  type ModelInfo,
  type PartitionSpec,
} from '../clavia/partitions';
import type { NordSession } from './session';
import { PARTITION_PROGRAM } from './opcodes';

/**
 * The protocol partition index to use for a given model's user Programs.
 *
 * Every program transfer (push / delete / organize / enumerate) addresses a
 * partition, and they historically all assumed the Stage-4 index
 * (`PARTITION_PROGRAM` = 6) — wrong for models whose layout differs (a
 * non-Stage-4 device silently reads/writes the wrong partition — the Stage 3
 * report). Precedence, most-trusted first:
 *   1. `index`       — hardware-confirmed (registry).
 *   2. `staticIndex` — recovered from NSM's product constructor (Add-order
 *                      ordinal; medium-high confidence, not yet HW-validated).
 *   3. `PARTITION_PROGRAM` — the Stage-4 default, behaviour-preserving last
 *                      resort for models with no evidence yet.
 *
 * This is only the starting point. Whether the connection may WRITE there is a
 * separate decision (`resolveDeviceAccess` in connect-probe.ts): only a trusted
 * hardware layout or a probe that finds the program files confirms it.
 */
export function resolveModelProgramPartition(model: ModelInfo | undefined): number {
  return programPartitionIndex(model) ?? programPartitionStaticIndex(model) ?? PARTITION_PROGRAM;
}

/**
 * Where one of a model's partitions sits on the connected Nord, or undefined
 * when it cannot be placed.
 *
 * A hardware-confirmed index on a fixed layout (Stage 4: Organ 7, Piano 8,
 * Synth 9) is used as it is. On a model whose layout can move with the OS
 * (Stage 2, Stage 2 EX: the user Pedal partition comes and goes), and on a model
 * that carries only the static order its firmware registers its partitions in
 * (Stage 3), the partition is the model's offset from the Program partition,
 * anchored on the connected keyboard's Program index (what the connect probe
 * found, or its best guess): Stage 3 Synth Presets at Program + 1, its Songs at
 * Program + 2, Stage 2 Synth at Program + 1. When the probe adopts another
 * Program index (an older Stage 2 OS puts Program one lower), the partition
 * moves with it.
 *
 * The same registry order (src/lib/clavia/partitions.ts, "Firmware registration
 * order = CQryPartList order") was confirmed against the Nord Sound Manager
 * library ids by clavia-nord-manager: Stage 3 Synth presets are partition 8 and
 * Songs partition 9.
 */
export function modelPartitionIndex(
  session: Pick<NordSession, 'programPartition'>, model: ModelInfo, partition: PartitionSpec,
): number | undefined {
  if (typeof partition.index === 'number' && !model.layoutVariesByOs) return partition.index;
  const program = model.partitions.find((p) => p.kind === 'program');
  const from = program?.index ?? program?.staticIndex;
  const own = partition.index ?? partition.staticIndex;
  if (typeof from !== 'number' || typeof own !== 'number') return undefined;
  return session.programPartition + (own - from);
}

