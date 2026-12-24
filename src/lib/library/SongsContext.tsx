import { createContext, useCallback, useContext, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useDevice } from '@/lib/device/DeviceContext';
import { identifyDevice } from '@/lib/device/connect-probe';
import { useSongsPrefs } from '@/lib/library/prefs';
import { useReportRepeatedIds } from '@/lib/library/useReportRepeatedIds';
import { filterSongs, songEntriesFromDevice, sortSongs } from '@/lib/library/song-entries';
import { enumerateSongs, modelHasSongs } from '@/lib/device/songs';
import { useListFilters } from '@/lib/library/useListFilters';
import type { NordSession } from '@/lib/device/session';
import type { ModelInfo } from '@/lib/clavia/partitions';

/** How the Stage 3 Songs read is going; `idle` means no Stage 3 is connected. */
export type SongsReadState = 'idle' | 'reading' | 'ready' | 'failed';

/** The connected Stage 3's Songs bank as one filtered/sorted list. Songs come
 *  only from a connected Nord today; recognition only — names/slots. */
function useSongsStateValue() {
  const { session, productId, songEntries, setSongEntries } = useDevice();
  const prefs = useSongsPrefs();
  const [query, setQuery] = useState('');

  // The connected Nord's model, when it is the model whose Songs OpenNord reads (Stage 3).
  const connected = identifyDevice(productId).model;
  const model = connected && modelHasSongs(connected) ? connected : undefined;

  // The outcome of the last enumeration, keyed to the connection it ran on:
  // until that connection's result lands the read state is `reading`, so a
  // result from an old connection never marks a new one ready or failed.
  const [read, setRead] = useState<{ session: NordSession; model: ModelInfo; state: 'ready' | 'failed' } | null>(null);

  // Enumerate the Songs bank on connect: Stage 3 partition 9 in the firmware
  // order (see songPartitionIndex). A failed or absent partition leaves the
  // list empty and reports why through readState.
  useEffect(() => {
    if (!session || !model) return;
    let cancelled = false;
    enumerateSongs(session, model)
      .then((listing) => {
        if (cancelled) return;
        setSongEntries(listing);
        setRead({ session, model, state: 'ready' });
      })
      .catch(() => { if (!cancelled) setRead({ session, model, state: 'failed' }); });
    return () => { cancelled = true; };
  }, [session, model, setSongEntries]);

  const readState: SongsReadState = !session || !model ? 'idle'
    : read && read.session === session && read.model === model ? read.state
    : 'reading';

  const rows = useMemo(() => songEntriesFromDevice(songEntries), [songEntries]);
  useReportRepeatedIds('song', rows);
  const listQuery = useDeferredValue(query);
  const shown = useMemo(
    () => sortSongs(filterSongs(rows, listQuery), prefs.sort, prefs.favorites),
    [rows, listQuery, prefs.sort, prefs.favorites],
  );
  const entryById = useCallback((id: string) => rows.find((e) => e.id === id), [rows]);
  const { filtered, clearFilters, ensureListed } = useListFilters(shown, [
    // Counts once the list has caught up with the search (listQuery).
    { active: listQuery.trim() !== '', reset: () => setQuery('') },
  ]);
  return {
    rows, clearFilters, filtered, ensureListed,
    shown, query, setQuery, prefs, entryById, session, readState,
  };
}

type SongsState = ReturnType<typeof useSongsStateValue>;
type SongsData = Pick<SongsState, 'rows' | 'ensureListed'>;
const Ctx = createContext<SongsState | null>(null);
const DataCtx = createContext<SongsData | null>(null);

export function SongsProvider({ children }: { children: ReactNode }) {
  const state = useSongsStateValue();
  // What the always-mounted shell reads (the rail's count, the ⌘K palette):
  // its own context, so a search keystroke here doesn't re-render the shell.
  const { rows, ensureListed } = state;
  const data = useMemo(() => ({ rows, ensureListed }), [rows, ensureListed]);
  return (
    <DataCtx.Provider value={data}>
      <Ctx.Provider value={state}>{children}</Ctx.Provider>
    </DataCtx.Provider>
  );
}

/** The entries and the jump-to helper, without the search state (see SongsProvider). */
export function useSongsData(): SongsData {
  const v = useContext(DataCtx);
  if (!v) throw new Error('useSongsData must be used within SongsProvider');
  return v;
}

export function useSongsState(): SongsState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSongsState must be used within SongsProvider');
  return v;
}
