// @vitest-environment jsdom
/**
 * The Song → Program handoff: a program a Song references opens its page in
 * Programs when the Programs list holds it on the Nord. This is the path from
 * a Song to a usable sound (see its page, save it or convert it).
 */
import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SongsSplit } from './SongsSplit';
import type { SongEntry } from '@/lib/library/song-entries';
import type { LibraryEntry } from '@/lib/library/types';

const open = { program: vi.fn(), preset: vi.fn(), song: vi.fn(), sample: vi.fn(), piano: vi.fn() };
const song: SongEntry = {
  id: 'nord-song:9:A:12', name: 'Set One', source: 'nord', typeLabel: '.ns3s', generation: 'Stage 3',
  slot: 'A:12', partition: 9,
  device: { bank: 0, slot: 1, name: 'Set One', categoryId: 0, version: 300, sizeBytes: 64, fourcc: 'ns3s' },
};
// A local copy comes first (not a link), then the program on the Nord, then a
// local-only program that must not be a link.
const programs: LibraryEntry[] = [
  { id: 'local:9', name: 'opening organ', source: 'local' },
  { id: 'nord-preset-check', name: 'Opening Organ', source: 'nord', slot: 'A:1', typeLabel: '.ns3p' },
  { id: 'local:2', name: 'Pad Layer', source: 'local' },
];
const state = {
  shown: [song], query: '', setQuery: () => {}, clearFilters: () => {}, filtered: false, readState: 'ready' as const,
  prefs: { sort: 'default' as const, favorites: new Set<string>(), setSort: () => {}, isFavoriteRow: () => false, toggleFavoriteRow: () => {} },
  entryById: (id: string) => (id === song.id ? song : undefined),
  session: { programPartition: 7 },
};

vi.mock('@/lib/library/SongsContext', () => ({ useSongsState: () => state }));
vi.mock('@/lib/library/LibraryContext', () => ({ useLibraryData: () => ({ rows: programs, ensureListed: () => {} }) }));
vi.mock('@/components/library/openEntry', () => ({
  useOpenEntry: () => open,
  useLeaveEntry: () => () => {},
}));
vi.mock('@/lib/responsive', () => ({ useSplitLayout: () => true }));
vi.mock('@/lib/device/songs', async (orig) => ({
  ...(await orig<typeof import('@/lib/device/songs')>()),
  pullSongPrograms: vi.fn(async () => ['Opening Organ', 'Pad Layer']),
  pullSong: vi.fn(),
}));
vi.mock('@/lib/download', () => ({ downloadBytes: vi.fn() }));

beforeEach(() => { open.program.mockClear(); open.song.mockClear(); });
afterEach(cleanup);

describe('SongsSplit', () => {
  it('opens the Nord program a song references, and leaves a local-only name plain', async () => {
    render(<SongsSplit selectedId={song.id} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Opening Organ' }));
    expect(open.program).toHaveBeenCalledTimes(1);
    expect(open.program).toHaveBeenCalledWith(programs[1]); // the On Nord row, not the local copy
    expect(screen.queryByRole('button', { name: 'Pad Layer' })).toBeNull();
  });

  it('opens a song row in Songs when selected', async () => {
    render(<SongsSplit />);
    // Clicking the row's name bubbles to the row (the star button has its own click).
    fireEvent.click(await screen.findByText('Set One'));
    expect(open.song).toHaveBeenCalledWith(song.id);
  });
});
