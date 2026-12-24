import { describe, it, expect } from 'vitest';
import { filterSongs, songEntriesFromDevice, sortSongs } from './song-entries';
import type { SongListing } from '../device/songs';

const listing = (): SongListing => ({
  partition: 9,
  entries: [
    { bank: 0, slot: 1, name: 'Set One', categoryId: 0, version: 300, sizeBytes: 20, fourcc: 'ns3s' },
    { bank: 1, slot: 0, name: 'Encore', categoryId: 0, version: 300, sizeBytes: 20, fourcc: 'ns3s' },
  ],
});

describe('song-entries', () => {
  it('maps the Nord’s Songs into Stage 3 entries with slot, partition and device entry', () => {
    const out = songEntriesFromDevice(listing());
    expect(out.map((e) => [e.id, e.name, e.slot, e.typeLabel, e.generation, e.partition, e.device?.slot])).toEqual([
      ['nord-song:9:A:12', 'Set One', 'A:12', '.ns3s', 'Stage 3', 9, 1],
      ['nord-song:9:B:11', 'Encore', 'B:11', '.ns3s', 'Stage 3', 9, 0],
    ]);
    expect(out.map((e) => e.source)).toEqual(['nord', 'nord']);
  });

  it('maps no listing to an empty list', () => {
    expect(songEntriesFromDevice(null)).toEqual([]);
  });

  it('filters by a case-insensitive name query', () => {
    const out = songEntriesFromDevice(listing());
    expect(filterSongs(out, 'enc').map((e) => e.name)).toEqual(['Encore']);
    expect(filterSongs(out, '  ').map((e) => e.name)).toEqual(['Set One', 'Encore']);
  });

  it('sorts by name with favourites first; the default keeps the Nord’s order', () => {
    const out = songEntriesFromDevice(listing());
    expect(sortSongs(out, 'name', new Set()).map((e) => e.name)).toEqual(['Encore', 'Set One']);
    expect(sortSongs(out, 'name', new Set(['nord-song:9:A:12'])).map((e) => e.name)).toEqual(['Set One', 'Encore']);
    expect(sortSongs(out, 'default', new Set()).map((e) => e.name)).toEqual(['Set One', 'Encore']);
  });
});
