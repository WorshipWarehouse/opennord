import { useMemo } from 'react';
import { useOpenEntry } from '@/components/library/openEntry';
import { useSongsState } from '@/lib/library/SongsContext';
import { useLibraryData } from '@/lib/library/LibraryContext';
import { foundOn } from '@/lib/library/found-on';
import { SongsBrowse } from './SongsBrowse';
import { SongInspector } from './SongInspector';
import { CategorySplit } from '@/components/library/CategorySplit';
import { EmptyNote, NotListedNote } from '@/components/library/EmptyNote';
import { useSplitLayout } from '@/lib/responsive';
import type { LibraryEntry } from '@/lib/library/types';

/**
 * Songs master/detail: the browse list of a connected Stage 3's Songs bank +
 * the Song inspector. `/library/songs/{-$songId}` renders this, with or
 * without a song; the open song comes from the route.
 */
export function SongsSplit({ selectedId }: { selectedId?: string }) {
  const wide = useSplitLayout();
  const s = useSongsState();
  const open = useOpenEntry();
  const { rows: programs } = useLibraryData();
  const entry = selectedId ? s.entryById(selectedId) : undefined;

  // A Song points to programs on the Nord. The Programs list holds them; a
  // link opens the program, where its sound can be seen, saved or converted.
  const programLinks = useMemo(() => {
    const byName = new Map<string, LibraryEntry>();
    for (const r of programs) {
      if (foundOn(r).includes('nord') && !byName.has(r.name.toLowerCase())) byName.set(r.name.toLowerCase(), r);
    }
    return {
      names: new Set(byName.keys()),
      open: (name: string) => { const r = byName.get(name.toLowerCase()); if (r) open.program(r); },
    };
  }, [programs, open]);

  const list = (
    <div className="lib-master">
      <SongsBrowse
        entries={s.shown}
        query={s.query} setQuery={s.setQuery} clearFilters={s.clearFilters} filtered={s.filtered}
        readState={s.readState}
        sort={s.prefs.sort} setSort={s.prefs.setSort}
        isFavorite={s.prefs.isFavoriteRow} toggleFavorite={s.prefs.toggleFavoriteRow}
        onSelect={(e) => open.song(e.id)}
        // selectedId may name any entry of the open row.
        activeId={entry?.id ?? selectedId}
      />
    </div>
  );

  const detail = entry
    ? <SongInspector key={entry.id} entry={entry} session={s.session} programLinks={programLinks} />
    : selectedId ? <NotListedNote noun="song" className="p-4" />
    : <EmptyNote className="p-4">Pick a song to see its details.</EmptyNote>;

  return (
    <CategorySplit
      wide={wide}
      master={list}
      detail={detail}
      hasDetail={!!selectedId}
      list="/library/songs"
      backLabel="← Songs"
      selectedId={selectedId}
    />
  );
}
