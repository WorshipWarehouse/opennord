// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest';
import { useState, type ReactNode } from 'react';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { SongsProvider, useSongsState } from './SongsContext';
import { MODELS } from '../clavia/partitions';
import type { SongListing } from '../device/songs';
import type { NordSession } from '../device/session';

// The provider's own sources, as each test sets them.
const device: {
  session: NordSession | null; productId: number; songEntries: SongListing | null;
  setSongEntries: (s: SongListing | null) => void;
} = { session: null, productId: 0, songEntries: null, setSongEntries: () => {} };
const prefs = { sort: 'default', favorites: new Set<string>(), setSort: () => {}, isFavoriteRow: () => false, toggleFavoriteRow: () => {} };

vi.mock('@/lib/device/DeviceContext', () => ({ useDevice: () => device }));
vi.mock('@/lib/library/prefs', () => ({ useSongsPrefs: () => prefs }));
vi.mock('@/lib/device/songs', async (orig) => ({
  ...(await orig<typeof import('@/lib/device/songs')>()),
  enumerateSongs: vi.fn(async () => null),
}));
import { enumerateSongs } from '@/lib/device/songs';

afterEach(() => {
  cleanup();
  vi.mocked(enumerateSongs).mockReset();
  device.session = null; device.productId = 0; device.songEntries = null;
});

const songListing = (): SongListing => ({
  partition: 9,
  entries: [
    { bank: 0, slot: 1, name: 'Set One', categoryId: 0, version: 300, sizeBytes: 100, fourcc: 'ns3s' },
    { bank: 1, slot: 0, name: 'Encore', categoryId: 0, version: 300, sizeBytes: 100, fourcc: 'ns3s' },
  ],
});
const sessionOn = (programPartition: number) => ({ programPartition } as unknown as NordSession);
/** A connection whose Songs listing lives in React state, as DeviceContext holds it. */
function Connected({ children }: { children: ReactNode }) {
  const [listing, setListing] = useState<SongListing | null>(null);
  device.songEntries = listing;
  device.setSongEntries = setListing;
  return <SongsProvider>{children}</SongsProvider>;
}

describe('songs from a connected Nord', () => {
  it('Stage 3: enumerates its Songs bank with the Stage 3 model and lists them as .ns3s / Stage 3', async () => {
    const session = sessionOn(7); // Program 7 → Songs 9
    device.session = session; device.productId = 0x0026;
    vi.mocked(enumerateSongs).mockResolvedValue(songListing());
    const { result } = renderHook(() => useSongsState(), { wrapper: Connected });

    await waitFor(() => expect(enumerateSongs).toHaveBeenCalledWith(session, MODELS['stage-3']));
    await waitFor(() => expect(result.current.rows.map((e) => [e.id, e.name, e.slot, e.typeLabel, e.generation, e.partition])).toEqual([
      ['nord-song:9:A:12', 'Set One', 'A:12', '.ns3s', 'Stage 3', 9],
      ['nord-song:9:B:11', 'Encore', 'B:11', '.ns3s', 'Stage 3', 9],
    ]));
    expect(result.current.readState).toBe('ready');
    expect(result.current.shown.map((e) => e.name)).toEqual(['Set One', 'Encore']);
  });

  it('reports a failed read and leaves the list empty', async () => {
    device.session = sessionOn(7); device.productId = 0x0026; // Stage 3
    vi.mocked(enumerateSongs).mockRejectedValueOnce(new Error('timeout'));
    const { result } = renderHook(() => useSongsState(), { wrapper: SongsProvider });
    expect(result.current.readState).toBe('reading');
    await waitFor(() => expect(result.current.readState).toBe('failed'));
    expect(result.current.rows).toEqual([]);
  });

  it('does not read Songs from a Nord that has none (Stage 4, Electro 6), or with no Nord', () => {
    device.session = sessionOn(6); device.productId = 0x002e; // Stage 4
    let h = renderHook(() => useSongsState(), { wrapper: SongsProvider });
    expect(h.result.current.readState).toBe('idle');
    cleanup();
    device.session = sessionOn(4); device.productId = 0x0029; // Electro 6
    h = renderHook(() => useSongsState(), { wrapper: SongsProvider });
    expect(h.result.current.readState).toBe('idle');
    cleanup();
    device.session = null; device.productId = 0; // disconnected
    h = renderHook(() => useSongsState(), { wrapper: SongsProvider });
    expect(h.result.current.readState).toBe('idle');
    expect(enumerateSongs).not.toHaveBeenCalled();
  });
});
