// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SongInspector } from './SongInspector';
import type { SongEntry } from '@/lib/library/song-entries';
import type { NordSession } from '@/lib/device/session';

vi.mock('@/lib/device/songs', async (orig) => ({
  ...(await orig<typeof import('@/lib/device/songs')>()),
  pullSongPrograms: vi.fn(),
  pullSong: vi.fn(),
}));
vi.mock('@/lib/download', () => ({ downloadBytes: vi.fn() }));
import { pullSong, pullSongPrograms } from '@/lib/device/songs';
import { downloadBytes } from '@/lib/download';

const song: SongEntry = {
  id: 'nord-song:9:A:12', name: 'Set One', source: 'nord', typeLabel: '.ns3s', generation: 'Stage 3',
  slot: 'A:12', partition: 9,
  device: { bank: 0, slot: 1, name: 'Set One', categoryId: 0, version: 300, sizeBytes: 64, fourcc: 'ns3s' },
};
const session = { programPartition: 7 } as NordSession;
const PROGRAMS = ['Opening Organ', 'Pad Layer', 'Wide Strings', 'Lead Line', 'Piano Layer'];

beforeEach(() => {
  vi.mocked(pullSongPrograms).mockReset();
  vi.mocked(pullSong).mockReset();
  vi.mocked(downloadBytes).mockReset();
});
afterEach(cleanup);

describe('SongInspector', () => {
  it('reads the song’s programs from the Nord when opened, in slot order', async () => {
    vi.mocked(pullSongPrograms).mockResolvedValue(PROGRAMS);
    render(<SongInspector entry={song} session={session} />);
    expect(screen.getByRole('status').textContent).toBe('Reading this song’s programs from your Nord…');
    expect(await screen.findByText('Opening Organ')).toBeTruthy();
    for (const name of PROGRAMS) expect(screen.getByText(name)).toBeTruthy();
    expect(pullSongPrograms).toHaveBeenCalledTimes(1);
    expect(pullSongPrograms).toHaveBeenCalledWith(session, song.device, 9);
  });

  it('shows a read error and retries on Try again', async () => {
    vi.mocked(pullSongPrograms).mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(PROGRAMS);
    render(<SongInspector entry={song} session={session} />);
    expect((await screen.findByRole('alert')).textContent).toContain('timeout');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Opening Organ')).toBeTruthy();
    expect(pullSongPrograms).toHaveBeenCalledTimes(2);
  });

  it('links a program that the Programs list holds, and leaves the others plain', async () => {
    const open = vi.fn();
    vi.mocked(pullSongPrograms).mockResolvedValue(PROGRAMS);
    render(
      <SongInspector
        entry={song} session={session}
        programLinks={{ names: new Set(['opening organ', 'piano layer']), open }}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Opening Organ' }));
    expect(open).toHaveBeenCalledWith('Opening Organ');
    expect(screen.queryByRole('button', { name: 'Pad Layer' })).toBeNull();
    expect(document.body.textContent).toContain('Open a linked program in Programs');
  });

  it('says when none of the song’s programs is in the Programs list', async () => {
    vi.mocked(pullSongPrograms).mockResolvedValue(PROGRAMS);
    render(<SongInspector entry={song} session={session} programLinks={{ names: new Set(), open: vi.fn() }} />);
    expect(await screen.findByText('Opening Organ')).toBeTruthy();
    expect(document.body.textContent).toContain('None of these programs are in the Programs list on this Nord.');
    expect(document.body.textContent).not.toContain('Open a linked program');
  });

  it('saves the song as a .ns3s file pulled from the Songs partition', async () => {
    vi.mocked(pullSongPrograms).mockResolvedValue(PROGRAMS);
    const bytes = new Uint8Array([1, 2, 3]);
    vi.mocked(pullSong).mockResolvedValue(bytes);
    render(<SongInspector entry={song} session={session} />);
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(downloadBytes).toHaveBeenCalledWith(bytes, 'Set One.ns3s'));
    expect(pullSong).toHaveBeenCalledWith(session, song.device, 9);
  });

  it('uses a filesystem-safe filename when saving', async () => {
    vi.mocked(pullSongPrograms).mockResolvedValue([]);
    const bytes = new Uint8Array([9]);
    vi.mocked(pullSong).mockResolvedValue(bytes);
    render(<SongInspector entry={{ ...song, name: 'Set/One: Live?' }} session={session} />);
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(downloadBytes).toHaveBeenCalledWith(bytes, 'Set_One_ Live_.ns3s'));
  });

  it('explains that a song needs the connected Stage 3 instead of reading it without a session', () => {
    render(<SongInspector entry={song} session={null} />);
    expect(screen.getByText('Connect your Nord Stage 3 to read this song’s programs.')).toBeTruthy();
    expect(pullSongPrograms).not.toHaveBeenCalled();
  });
});
