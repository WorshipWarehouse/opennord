import { describe, it, expect, vi } from 'vitest';
import {
  decodeSongPrograms, enumerateSongs, modelHasSongs, pullSong, pullSongPrograms, songPartitionIndex, SONG_FOURCC,
} from './songs';
import type { ProgramEntry } from './transfer';
import { MODELS } from '../clavia/partitions';
import { CQryFileGetDependency } from './opcodes';

vi.mock('./transfer', async (orig) => ({
  ...(await orig<typeof import('./transfer')>()),
  enumerateFiles: vi.fn(),
  pullFile: vi.fn(),
}));
import { enumerateFiles, pullFile } from './transfer';

const entry = (name: string, fourcc = SONG_FOURCC, over: Partial<ProgramEntry> = {}): ProgramEntry => ({
  bank: 0, slot: 0, name, categoryId: 0, version: 300, sizeBytes: 100, fourcc, ...over,
});

const opened: number[] = [];
const requests: { msgId: number; words: number[] }[] = [];
const sessionOn = (programPartition = 7, reply: { status: number; payload: Uint8Array } = { status: 0, payload: new Uint8Array(16) }) => ({
  programPartition,
  withSession: (p: number, fn: () => unknown) => { opened.push(p); return Promise.resolve(fn()); },
  request: (msgId: number, words: number[]) => { requests.push({ msgId, words }); return Promise.resolve(reply); },
}) as never;

const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

/** A `0x29` Song detail payload in the Stage 3 layout: 16-byte header, then
 *  each slot record (flag + 7 zeros, library id 0x07, 7-byte ref, name, NUL,
 *  and the 12-byte slot trailer). */
function songReply(names: string[], count = names.length, trailer = [0, 0, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]): Uint8Array {
  const out: number[] = [...u32(0), ...u32(0), ...u32(2), ...u32(count)];
  names.forEach((name, i) => {
    const nb = [...new TextEncoder().encode(name)];
    out.push(
      1, 0, 0, 0, 0, 0, 0, 0,           // active flag + 7 zero bytes
      0x07, 0x9c, 0xd5, 0x1e, 0xb5, i, 0, 0, // Programs library id + 7-byte file reference
      nb.length, ...nb,                 // name length + ASCII name
      0, ...trailer,                    // NUL terminator + trailer
    );
  });
  return new Uint8Array(out);
}

describe('device/songs', () => {
  it('Stage 3 is the model with Songs; its bank sits at Program + 2, moving with an adopted Program index', () => {
    expect(modelHasSongs(MODELS['stage-3'])).toBe(true);
    expect(modelHasSongs(MODELS['stage-4'])).toBe(false);
    expect(modelHasSongs(MODELS['stage-2'])).toBe(false);
    expect(modelHasSongs(MODELS['electro-6'])).toBe(false);
    expect(songPartitionIndex({ programPartition: 7 }, MODELS['stage-3'])).toBe(9); // Program 7 → Songs 9
    expect(songPartitionIndex({ programPartition: 6 }, MODELS['stage-3'])).toBe(8); // probe adopted Program 6
    expect(songPartitionIndex({ programPartition: 6 }, MODELS['stage-4'])).toBeUndefined();
    expect(songPartitionIndex({ programPartition: 7 }, undefined)).toBeUndefined();
  });

  it('Stage 3: enumerates partition 9 and keeps only ns3s files', async () => {
    opened.length = 0;
    vi.mocked(enumerateFiles).mockResolvedValueOnce([
      entry('Set One', 'ns3s'), entry('Fat Lead', 'ns3y'), entry('Encore', 'ns3s', { bank: 1, slot: 0 }),
    ]);
    const listing = await enumerateSongs(sessionOn(7), MODELS['stage-3']);
    expect(opened).toEqual([9]);
    expect(listing?.partition).toBe(9);
    expect(listing?.entries.map((e) => [e.name, e.bank, e.slot, e.fourcc])).toEqual([
      ['Set One', 0, 0, 'ns3s'], ['Encore', 1, 0, 'ns3s'],
    ]);
  });

  it('Stage 3: Songs move with a Program index the connect probe adopted', async () => {
    opened.length = 0;
    vi.mocked(enumerateFiles).mockResolvedValueOnce([entry('Set One')]);
    const listing = await enumerateSongs(sessionOn(6), MODELS['stage-3']); // Program found at 6
    expect(opened).toEqual([8]);
    expect(listing?.partition).toBe(8);
  });

  it('a model with no Songs bank (Stage 4) returns null and opens no partition', async () => {
    opened.length = 0;
    const listing = await enumerateSongs(sessionOn(6), MODELS['stage-4']);
    expect(listing).toBeNull();
    expect(opened).toEqual([]);
    expect(enumerateFiles).not.toHaveBeenCalled();
  });

  it('pullSong opens the given partition and returns the CBIN bytes', async () => {
    opened.length = 0;
    vi.mocked(pullFile).mockResolvedValueOnce(new Uint8Array([1, 2, 3]));
    const bytes = await pullSong(sessionOn(7), entry('Set One', 'ns3s', { slot: 1 }), 9);
    expect(opened).toEqual([9]);
    expect([...bytes]).toEqual([1, 2, 3]);
  });

  it('pullSongPrograms asks the 0x28 detail query in the Songs partition and decodes the names', async () => {
    opened.length = 0;
    requests.length = 0;
    const names = ['Opening Organ', 'Pad Layer', 'Wide Strings'];
    const session = sessionOn(7, { status: 0, payload: songReply(names) });
    expect(await pullSongPrograms(session, entry('Set One', 'ns3s', { bank: 2, slot: 7 }), 9)).toEqual(names);
    expect(opened).toEqual([9]);
    expect(requests).toEqual([{ msgId: CQryFileGetDependency, words: [2, 7] }]);
  });

  it('pullSongPrograms reports a refused detail query', async () => {
    const session = sessionOn(7, { status: 2, payload: new Uint8Array(16) });
    await expect(pullSongPrograms(session, entry('Set One'), 9)).rejects.toThrow(/Song detail query failed \(status 2\)/);
  });
});

describe('decodeSongPrograms', () => {
  it('decodes the five program names of a Stage 3 Song reply, in slot order', () => {
    const names = ['Grand Piano', 'Electric Piano', 'B3 Organ', 'Synth Pad', 'Synth Lead'];
    expect(decodeSongPrograms(songReply(names))).toEqual(names);
  });

  it('handles fewer slots than the five a Song usually holds', () => {
    expect(decodeSongPrograms(songReply(['Solo Piano', 'Strings'], 2))).toEqual(['Solo Piano', 'Strings']);
  });

  it('returns no names for an empty or short payload', () => {
    expect(decodeSongPrograms(new Uint8Array(0))).toEqual([]);
    expect(decodeSongPrograms(new Uint8Array(15))).toEqual([]);
  });

  it('stops at a cut-short reply instead of inventing a name', () => {
    const full = songReply(['First Program', 'Second Program', 'Third Program'], 3);
    // Cut just after the second name's first bytes: only the first name is whole.
    const secondNameStart = 16 + (17 + 'First Program'.length + 12) + 17;
    expect(decodeSongPrograms(full.subarray(0, secondNameStart + 4))).toEqual(['First Program']);
  });

  it('stops at a name that is not printable ASCII', () => {
    const bad = songReply(['Good Name', 'Bad\u0001Name']);
    expect(decodeSongPrograms(bad)).toEqual(['Good Name']);
  });

  it('stops at a garbled count larger than the slots present', () => {
    expect(decodeSongPrograms(songReply(['Only One'], 5))).toEqual(['Only One']);
  });

  it('skips an empty slot without hiding programs in later slots', () => {
    expect(decodeSongPrograms(songReply(['First Program', '', 'Third Program'], 3))).toEqual(['First Program', 'Third Program']);
  });
});
