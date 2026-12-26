// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest';
import { useState, type ReactNode } from 'react';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { PresetsProvider, usePresetsState } from './PresetsContext';
import { MODELS } from '../clavia/partitions';
import type { PresetGroup } from '../device/presets';
import type { NordSession } from '../device/session';

// The provider's own sources, as each test sets them.
const device: {
  session: NordSession | null; productId: number; presetEntries: PresetGroup[];
  setPresetEntries: (g: PresetGroup[]) => void;
} = { session: null, productId: 0, presetEntries: [], setPresetEntries: () => {} };
const folder = { result: { presets: [] as unknown[] } };
const imported = { entries: [], add: vi.fn(async () => {}), remove: async () => {} };
const prefs = { sort: 'default', favorites: new Set<string>(), setSort: () => {}, isFavoriteRow: () => false, toggleFavoriteRow: () => {} };
const cloud = { status: 'absent', items: [], files: new Map(), reading: new Set(), failed: new Map(), read: vi.fn(), refresh: vi.fn() };

vi.mock('@/lib/device/DeviceContext', () => ({ useDevice: () => device }));
vi.mock('@/lib/folder/FolderContext', () => ({ useFolder: () => folder }));
vi.mock('@/lib/library/useImportedPresets', () => ({ useImportedPresets: () => imported }));
vi.mock('@/lib/library/prefs', () => ({ usePresetsPrefs: () => prefs }));
vi.mock('@/lib/library/CloudSnapshotContext', () => ({ useCloudSnapshot: () => cloud }));
vi.mock('@/lib/library/useFingerprints', () => ({ useFingerprints: () => new Map() }));
vi.mock('@/lib/device/presets', async (orig) => ({
  ...(await orig<typeof import('@/lib/device/presets')>()),
  enumeratePresets: vi.fn(async () => []),
}));
import { enumeratePresets } from '@/lib/device/presets';

afterEach(() => { cleanup(); vi.mocked(enumeratePresets).mockClear(); device.session = null; device.productId = 0; });

const ns3SynthGroup = (): PresetGroup => ({
  kind: 'synth-preset', partition: 8,
  entries: [{ bank: 0, slot: 0, name: 'Fat Lead', categoryId: 0, version: 300, sizeBytes: 100, fourcc: 'ns3y' }],
});
const sessionOn = (programPartition: number) => ({ programPartition } as unknown as NordSession);
/** A connection whose preset groups live in React state, as DeviceContext holds them. */
function Connected({ children }: { children: ReactNode }) {
  const [groups, setGroups] = useState<PresetGroup[]>([]);
  device.presetEntries = groups;
  device.setPresetEntries = setGroups;
  return <PresetsProvider>{children}</PresetsProvider>;
}

describe('presets from a connected Nord', () => {
  it('Stage 3: enumerates its Synth bank with the Stage 3 model and lists them as .ns3y / Stage 3', async () => {
    const session = sessionOn(7); // Program 7 → Synth Presets 8
    device.session = session; device.productId = 0x0026;
    vi.mocked(enumeratePresets).mockResolvedValue([ns3SynthGroup()]);
    const { result } = renderHook(() => usePresetsState(), { wrapper: Connected });

    await waitFor(() => expect(enumeratePresets).toHaveBeenCalledWith(session, MODELS['stage-3']));
    await waitFor(() => expect(result.current.all.map((e) => [e.id, e.name, e.typeLabel, e.generation, e.partition])).toEqual([
      ['nord-preset:8:A:11', 'Fat Lead', '.ns3y', 'Stage 3', 8],
    ]));
    expect(result.current.nordCount).toBe(1);
    expect(result.current.generations).toEqual(['Stage 3']);
  });

  it('Stage 4: enumerates its Organ, Piano and Synth banks with the Stage 4 model and lists them as .ns4o / Stage 4', async () => {
    const session = sessionOn(6);
    device.session = session; device.productId = 0x002e;
    vi.mocked(enumeratePresets).mockResolvedValue([{
      kind: 'organ-preset', partition: 7,
      entries: [{ bank: 0, slot: 0, name: 'Drawbars', categoryId: 0, version: 100, sizeBytes: 80, fourcc: 'ns4o' }],
    }]);
    const { result } = renderHook(() => usePresetsState(), { wrapper: Connected });

    await waitFor(() => expect(enumeratePresets).toHaveBeenCalledWith(session, MODELS['stage-4']));
    await waitFor(() => expect(result.current.all.map((e) => [e.id, e.typeLabel, e.generation])).toEqual([
      ['nord-preset:7:A:11', '.ns4o', 'Stage 4'],
    ]));
  });

  it('does not list presets from a Nord whose presets OpenNord does not browse (an Electro 6), or with no Nord', async () => {
    device.session = sessionOn(4); device.productId = 0x0029; // Electro 6
    renderHook(() => usePresetsState(), { wrapper: PresetsProvider });
    expect(enumeratePresets).not.toHaveBeenCalled();
    cleanup();
    device.session = null; device.productId = 0; // disconnected
    renderHook(() => usePresetsState(), { wrapper: PresetsProvider });
    expect(enumeratePresets).not.toHaveBeenCalled();
  });
});
