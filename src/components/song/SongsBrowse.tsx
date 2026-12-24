import { useMemo } from 'react';
import '../library/library.css';
import { BrowseToolbar } from '../ui';
import { CategoryPanel } from '../library/CategoryPanel';
import { LibraryCard } from '../library/LibraryCard';
import { useStableCallback } from '@/lib/useStableCallback';
import { LibraryEmpty } from '../library/LibraryEmpty';
import { SlotTag } from '../library/SlotTag';
import type { SongEntry } from '@/lib/library/song-entries';
import { parseSongSort, type SongSort } from '@/lib/library/prefs';
import type { SongsReadState } from '@/lib/library/SongsContext';

const SORT_LABEL: Record<SongSort, string> = { default: 'Default', name: 'Name (A–Z)' };

/** What an empty songs list means, told apart so a connected Stage 3 is not told to connect. */
function emptyMessage(readState: SongsReadState): string {
  switch (readState) {
    case 'failed': return 'Couldn’t read songs from your Nord. Check the connection, then reconnect.';
    case 'reading': return 'Reading songs from your Nord…';
    case 'ready': return 'No songs on this Nord yet.';
    case 'idle': return 'Connect a Nord Stage 3 to read its Songs here.';
  }
}

export function SongsBrowse({
  entries, query, setQuery, clearFilters, filtered, readState, sort, setSort, isFavorite, toggleFavorite, onSelect, activeId,
}: {
  entries: SongEntry[];
  query: string; setQuery: (q: string) => void;
  /** Every filter off and the search cleared (from the list's context). */
  clearFilters: () => void;
  /** Whether any filter or search is narrowing the list (from the list's context). */
  filtered: boolean;
  /** How the connected Stage 3's Songs read is going (from the list's context). */
  readState: SongsReadState;
  sort: SongSort; setSort: (s: SongSort) => void;
  /** A row is a favourite (prefs' isFavoriteRow). */
  isFavorite: (e: SongEntry) => boolean;
  toggleFavorite: (e: SongEntry) => void;
  onSelect: (e: SongEntry) => void;
  /** The entry open in the detail pane, highlighted in the list. */
  activeId?: string | null;
}) {
  const sortOptions = (Object.keys(SORT_LABEL) as SongSort[]).map((k) => ({ key: k, label: SORT_LABEL[k] }));

  // Stable handlers and a memoised row list: a search keystroke (or any
  // parent render) with the same entries reuses the rows.
  const onSelectStable = useStableCallback(onSelect);
  const toggleFavoriteStable = useStableCallback(toggleFavorite);
  const rows = useMemo(() => entries.map((e) => (
    <LibraryCard
      key={e.id}
      name={e.name}
      source={e.source}
      sources={e.sources}
      favorite={isFavorite(e)}
      onToggleFavorite={() => toggleFavoriteStable(e)}
      onOpen={() => onSelectStable(e)}
      selected={e.id === activeId}
      badge={<SlotTag>{e.slot ?? 'Song'}</SlotTag>}
      footExtras={<><SlotTag>{e.typeLabel ?? '.ns3s'}</SlotTag><SlotTag>Stage 3</SlotTag></>}
    />
  )), [entries, activeId, isFavorite, onSelectStable, toggleFavoriteStable]);

  return (
    <CategoryPanel
      title="Songs"
      counts={`${entries.length} song${entries.length !== 1 ? 's' : ''}`}
      toolbar={
        <BrowseToolbar
          query={query} onQuery={setQuery} placeholder="Search songs…"
          facets={[]}
          sort={sort} sortOptions={sortOptions} onSort={(k) => setSort(parseSongSort(k))} sortAriaLabel="Sort songs"
        />
      }
      isEmpty={entries.length === 0}
      emptyState={
        <LibraryEmpty noun="song" filtered={filtered} onClear={clearFilters}>
          <p>{emptyMessage(readState)}</p>
        </LibraryEmpty>
      }
    >
      {rows}
    </CategoryPanel>
  );
}
