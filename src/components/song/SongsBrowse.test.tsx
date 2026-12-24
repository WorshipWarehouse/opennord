// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SongsBrowse } from './SongsBrowse';
import type { SongEntry } from '@/lib/library/song-entries';
import type { SongsReadState } from '@/lib/library/SongsContext';

const rows: SongEntry[] = [
  { id: 'nord-song:9:A:12', name: 'Set One', source: 'nord', typeLabel: '.ns3s', generation: 'Stage 3', slot: 'A:12', partition: 9 },
  { id: 'nord-song:9:D:11', name: 'Encore', source: 'nord', typeLabel: '.ns3s', generation: 'Stage 3', slot: 'D:11', partition: 9 },
];
const noop = () => {};
const props = {
  query: '', setQuery: noop, clearFilters: noop, filtered: false, readState: 'idle' as SongsReadState,
  sort: 'default' as const, setSort: noop, isFavorite: () => false, toggleFavorite: noop, onSelect: noop,
};

describe('SongsBrowse', () => {
  it('lists the Stage 3 songs with their slot and file type', () => {
    const html = renderToStaticMarkup(<SongsBrowse {...props} readState="ready" entries={rows} activeId="nord-song:9:A:12" />);
    expect(html).toContain('2 songs');
    expect(html).toContain('Set One');
    expect(html).toContain('Encore');
    expect(html).toContain('A:12');
    expect(html).toContain('D:11');
    expect(html).toContain('.ns3s');
    expect(html.match(/Stage 3/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it('tells no Nord, a read in progress, an empty bank and a failed read apart', () => {
    const empty = (readState: SongsReadState) =>
      renderToStaticMarkup(<SongsBrowse {...props} readState={readState} entries={[]} />);
    expect(empty('idle')).toContain('Connect a Nord Stage 3 to read its Songs here.');
    expect(empty('reading')).toContain('Reading songs from your Nord…');
    expect(empty('ready')).toContain('No songs on this Nord yet.');
    expect(empty('failed')).toContain('Couldn’t read songs from your Nord. Check the connection, then reconnect.');
  });

  it('shows the no-match hint when a search empties the list, not the connect hint', () => {
    const filtered = renderToStaticMarkup(<SongsBrowse {...props} readState="ready" entries={[]} filtered query="zzz" />);
    expect(filtered).toContain('No songs match your filter.');
    expect(filtered).not.toContain('Connect a Nord Stage 3');
  });
});
