import type { SongListing } from '../device/songs';
import type { ProgramEntry } from '../device/transfer';
import { formatDeviceSlot } from '../clavia/slot';
import { matchesQuery, sortWithFavorites } from './browse';
import { withUniqueIds } from './unique-ids';
import type { FoundOn } from './found-on';
import type { LibrarySource } from './types';
import type { SongSort } from './prefs';

/** One Song in the Songs browser — a Song on a connected Stage 3. */
export interface SongEntry extends FoundOn {
  id: string;            // "nord-song:<partition>:<slot>"
  name: string;
  source: LibrarySource;
  /** The file type, ".ns3s". */
  typeLabel?: string;
  /** The Stage model the Song is for (Stage 3). */
  generation?: 'Stage 3';
  slot?: string;         // device — "A:12"
  device?: ProgramEntry; // device — the enumerated entry, for pullSong / pullSongPrograms
  partition?: number;    // device — the Songs partition index
}

/** Map the Nord's enumerated Songs into entries. The Songs bank is the Stage 3's. */
export function songEntriesFromDevice(listing: SongListing | null): SongEntry[] {
  if (!listing) return [];
  return withUniqueIds(listing.entries.map((e): SongEntry => {
    const slot = formatDeviceSlot(e.bank, e.slot);
    return {
      id: `nord-song:${listing.partition}:${slot}`, name: e.name, source: 'nord' as const,
      typeLabel: `.${e.fourcc.toLowerCase()}`, generation: 'Stage 3' as const, slot,
      device: e, partition: listing.partition,
    };
  }));
}

/** Filter by a case-insensitive name query. */
export function filterSongs(entries: SongEntry[], query: string): SongEntry[] {
  return entries.filter((e) => matchesQuery(e.name, query));
}

/** Order Songs: favourites first, then the chosen sort. Pure, non-mutating. */
export function sortSongs(entries: SongEntry[], sort: SongSort, favorites: ReadonlySet<string>): SongEntry[] {
  const byKey = (a: SongEntry, b: SongEntry): number => (sort === 'name' ? a.name.localeCompare(b.name) : 0);
  return sortWithFavorites(entries, favorites, byKey);
}
