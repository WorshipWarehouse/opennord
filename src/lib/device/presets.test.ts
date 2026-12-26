import { describe, it, expect, vi } from 'vitest';
import { enumeratePresets, pullPreset } from './presets';
import { modelPartitionIndex } from './program-partition';
import type { ProgramEntry } from './transfer';
import { MODELS, type ModelInfo, type PartitionSpec } from '../clavia/partitions';

vi.mock('./transfer', async (orig) => ({
  ...(await orig<typeof import('./transfer')>()),
  enumerateFiles: vi.fn(),
  pullFile: vi.fn(),
}));
import { enumerateFiles, pullFile } from './transfer';

const entry = (n: string, fourcc = 'ns4y'): ProgramEntry =>
  ({ bank: 0, slot: 0, name: n, categoryId: 0, version: 100, sizeBytes: 10, fourcc });
// withSession(partition, fn) → just runs fn (records the partition it was opened on)
const opened: number[] = [];
const sessionOn = (programPartition = 6) => ({
  programPartition,
  withSession: (p: number, fn: () => unknown) => { opened.push(p); return Promise.resolve(fn()); },
}) as never;

const model = { id: 'stage-4', partitions: [
  { kind: 'program', label: 'Programs', index: 6 },
  { kind: 'organ-preset', label: 'Organ Presets', fourcc: 'ns4o', index: 7 },
  { kind: 'piano-preset', label: 'Piano Presets', fourcc: 'ns4n', index: 8 },
  { kind: 'synth-preset', label: 'Synth Presets', fourcc: 'ns4y', index: 9 },
] } as never;

const partitionOf = (modelId: keyof typeof MODELS, kind: PartitionSpec['kind']): PartitionSpec =>
  MODELS[modelId].partitions.find((p) => p.kind === kind)!;

describe('device/presets', () => {
  it('Stage 4: enumerates each preset partition by its registry index, tagging kind+partition', async () => {
    opened.length = 0;
    vi.mocked(enumerateFiles).mockResolvedValueOnce([entry('Organ1', 'ns4o')])
      .mockResolvedValueOnce([entry('Piano1', 'ns4n')]).mockResolvedValueOnce([entry('Synth1', 'ns4y')]);
    const groups = await enumeratePresets(sessionOn(), model);
    expect(opened).toEqual([7, 8, 9]);                       // program partition (6) skipped
    expect(groups.map((g) => [g.kind, g.partition, g.entries[0].name]))
      .toEqual([['organ-preset', 7, 'Organ1'], ['piano-preset', 8, 'Piano1'], ['synth-preset', 9, 'Synth1']]);
  });

  it('skips a partition that fails to enumerate (best-effort)', async () => {
    opened.length = 0;
    vi.mocked(enumerateFiles).mockRejectedValueOnce(new Error('no organ'))
      .mockResolvedValueOnce([entry('Piano1', 'ns4n')]).mockResolvedValueOnce([entry('Synth1', 'ns4y')]);
    const groups = await enumeratePresets(sessionOn(), model);
    expect(groups.map((g) => g.kind)).toEqual(['piano-preset', 'synth-preset']); // organ dropped, not thrown
  });

  it('keeps only the files of each partition’s own preset type', async () => {
    opened.length = 0;
    vi.mocked(enumerateFiles)
      .mockResolvedValueOnce([entry('Drawbars', 'ns4o'), entry('Program', 'ns4p')])
      .mockResolvedValueOnce([entry('Stage 4 synth', 'ns4y')])           // not an ns4n: the Piano bank is empty
      .mockResolvedValueOnce([entry('Pad', 'ns4y'), entry('Organ', 'ns4o')]);
    const groups = await enumeratePresets(sessionOn(), model);
    expect(groups.map((g) => [g.kind, g.entries.map((e) => e.name)]))
      .toEqual([['organ-preset', ['Drawbars']], ['synth-preset', ['Pad']]]);
  });

  it('Stage 3: finds the Synth bank at partition 8 (Program + 1) and keeps only its ns3y files', async () => {
    opened.length = 0;
    vi.mocked(enumerateFiles).mockResolvedValueOnce([entry('Fat Lead', 'ns3y'), entry('Set A', 'ns3s')]);
    const groups = await enumeratePresets(sessionOn(7), MODELS['stage-3']);
    expect(opened).toEqual([8]); // Program 7; Song (9) is not a preset bank
    expect(groups.map((g) => [g.kind, g.partition])).toEqual([['synth-preset', 8]]);
    expect(groups[0].entries.map((e) => e.name)).toEqual(['Fat Lead']);
  });

  it('Stage 3: moves with a Program index the probe adopted', async () => {
    opened.length = 0;
    vi.mocked(enumerateFiles).mockResolvedValueOnce([entry('Pad', 'ns3y')]);
    const groups = await enumeratePresets(sessionOn(6), MODELS['stage-3']); // program found at 6
    expect(opened).toEqual([7]);
    expect(groups.map((g) => [g.kind, g.partition])).toEqual([['synth-preset', 7]]);
  });

  it('Stage 2: finds the Synth bank at Program + 1, moving with the OS layout, and keeps ns2s files', async () => {
    opened.length = 0;
    vi.mocked(enumerateFiles).mockResolvedValueOnce([entry('Lead', 'ns2s')]);
    const groups = await enumeratePresets(sessionOn(6), MODELS['stage-2']); // current OS: Program 6
    expect(opened).toEqual([7]);
    expect(groups[0]).toMatchObject({ kind: 'synth-preset', partition: 7 });
    expect(groups[0].entries[0].fourcc).toBe('ns2s');

    // Older OS: no user Pedal partition, so Program was probed one lower (5).
    opened.length = 0;
    vi.mocked(enumerateFiles).mockResolvedValueOnce([entry('Lead', 'ns2s')]);
    await enumeratePresets(sessionOn(5), MODELS['stage-2']);
    expect(opened).toEqual([6]); // Program 5 → Synth 6
  });

  it('places a preset bank by its registry index, its static order, or the OS-shifted offset — or not at all', () => {
    const synth = (id: keyof typeof MODELS) => partitionOf(id, 'synth-preset');
    expect(modelPartitionIndex({ programPartition: 6 }, MODELS['stage-4'], synth('stage-4'))).toBe(9); // hardware-confirmed index
    expect(modelPartitionIndex({ programPartition: 7 }, MODELS['stage-3'], synth('stage-3'))).toBe(8); // static order, Program 7
    expect(modelPartitionIndex({ programPartition: 6 }, MODELS['stage-3'], synth('stage-3'))).toBe(7); // probe adopted Program 6
    expect(modelPartitionIndex({ programPartition: 6 }, MODELS['stage-2'], synth('stage-2'))).toBe(7); // registry layout
    expect(modelPartitionIndex({ programPartition: 5 }, MODELS['stage-2'], synth('stage-2'))).toBe(6); // older OS, one lower
    expect(modelPartitionIndex({ programPartition: 6 }, MODELS['stage-2-ex'], synth('stage-2-ex'))).toBe(7);
    // No Program partition in the registry: the bank cannot be placed.
    const odd = { id: 'stage-3', partitions: [] } as unknown as ModelInfo;
    expect(modelPartitionIndex({ programPartition: 7 }, odd, { kind: 'synth-preset', label: 'Synth', native: false, staticIndex: 0 })).toBeUndefined();
  });

  it('pullPreset opens the given partition and returns bytes', async () => {
    opened.length = 0;
    vi.mocked(pullFile).mockResolvedValueOnce(new Uint8Array([1, 2, 3]));
    const bytes = await pullPreset(sessionOn(), entry('Pad', 'ns3y'), 8);
    expect(opened).toEqual([8]);
    expect([...bytes]).toEqual([1, 2, 3]);
  });
});
