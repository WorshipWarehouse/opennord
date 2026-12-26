import { enumerateFiles, pullFile, type ProgramEntry } from './transfer';
import type { NordSession } from './session';
import type { ModelInfo, PartitionSpec } from '../clavia/partitions';
import { modelPartitionIndex } from './program-partition';
import { CQryFileGetDependency } from './opcodes';
import { NordError } from './protocol';
import { readAsciiFixed } from '../clavia/ascii';
import { readU32BE } from './payload-io';

/** The Stage 3 Song file tag (its Songs library / firmware partition, `ns3s`). */
export const SONG_FOURCC = 'ns3s';

/** The Songs bank on a connected Nord: the partition it was read from, and its files. */
export interface SongListing { partition: number; entries: ProgramEntry[] }

/** The model's Songs partition when OpenNord reads its Songs (Stage 3, `ns3s`). */
export function songPartition(model: ModelInfo | undefined): PartitionSpec | undefined {
  return model?.partitions.find((p) => p.kind === 'setlist' && p.fourcc?.toLowerCase() === SONG_FOURCC);
}

/** True for a model whose Songs bank OpenNord lists and reads (Stage 3). */
export function modelHasSongs(model: ModelInfo | undefined): boolean {
  return songPartition(model) !== undefined;
}

/**
 * Where a model's Songs sit on the connected Nord, or undefined when they
 * cannot be placed: the model's offset from Program anchored on the session's
 * Program partition. Stage 3 registers Songs two after Program (Program 7 →
 * Songs 9; a Program index the probe adopted at 6 → Songs 8), which is the
 * same order clavia-nord-manager's Song library id 9 follows.
 */
export function songPartitionIndex(
  session: Pick<NordSession, 'programPartition'>, model: ModelInfo | undefined,
): number | undefined {
  const p = model && songPartition(model);
  return p && model ? modelPartitionIndex(session, model, p) : undefined;
}

/**
 * Enumerate the Songs bank of the connected Nord (Stage 3, partition 9 in the
 * firmware order — the bank clavia-nord-manager lists as its Songs library 9).
 * Keeps only the files tagged `ns3s`. A model with no Songs bank yields null;
 * an error opening or listing the partition rejects so the caller can leave
 * the list empty. Recognition only — names/slots, no byte pull.
 */
export async function enumerateSongs(session: NordSession, model: ModelInfo): Promise<SongListing | null> {
  const partition = songPartitionIndex(session, model);
  if (partition === undefined) return null;
  const entries = await session.withSession(partition, () => enumerateFiles(session));
  return { partition, entries: entries.filter((e) => e.fourcc.toLowerCase() === SONG_FOURCC) };
}

/** Pull one Song off the board (full CBIN `.ns3s` bytes), scoped to its partition. */
export function pullSong(session: NordSession, entry: ProgramEntry, partition: number): Promise<Uint8Array> {
  return session.withSession(partition, () => pullFile(session, entry));
}

/** Bytes after a program name in one Song slot record before the next slot: the
 *  NUL terminator, 3 zero bytes, then 8 × 0xFF. From the real Stage 3 `0x29`
 *  Song detail replies. */
const SONG_SLOT_TRAILER = 12;
/** The slots a Song holds (the Stage 3 reply reports 5). A sanity bound on a
 *  garbled count. */
const MAX_SONG_PROGRAMS = 8;

/**
 * Decode a Stage 3 `0x29` Song detail reply: the programs a Song references,
 * in slot order. The reply payload is `{status, bank, slot, count}` (4 × u32),
 * then `count` slot records: an active flag (1 byte) + 7 zero bytes, the
 * Programs library id (1 byte, 0x07), a 7-byte file reference, the name length
 * (1 byte), the ASCII program name, a NUL, and an 11-byte trailer. Only the
 * name is surfaced — the file reference is a device-internal id.
 *
 * Pure and bounds-guarded: a short or garbled reply yields the names read so
 * far rather than throwing or inventing one. An empty slot (name length 0) is
 * skipped, so it does not hide programs in later slots. Matches the 14 real
 * Song replies in the clavia-nord-manager Stage 3 capture (5 active slots each).
 */
export function decodeSongPrograms(payload: Uint8Array): string[] {
  if (payload.length < 16) return [];
  const count = readU32BE(payload, 12);
  const names: string[] = [];
  let off = 16;
  for (let i = 0; i < count && i < MAX_SONG_PROGRAMS; i++) {
    if (off + 17 > payload.length) break;
    const nameLen = payload[off + 16];
    const start = off + 17;
    if (start + nameLen > payload.length) break;
    if (nameLen > 0) {
      if (nameLen > 127 || !isPrintableAscii(payload, start, nameLen)) break;
      names.push(readAsciiFixed(payload, start, nameLen));
    }
    off = start + nameLen + SONG_SLOT_TRAILER;
  }
  return names;
}

function isPrintableAscii(payload: Uint8Array, start: number, length: number): boolean {
  for (let i = start; i < start + length; i++) {
    const b = payload[i];
    if (b < 0x20 || b > 0x7e) return false;
  }
  return true;
}

/**
 * Read the programs a Song references from the Nord: the `0x28` detail query
 * (its `0x29` reply carries the program names) inside a session on the Song's
 * partition, as clavia-nord-manager selects the Songs library before asking.
 * Read-only; the device-local file references are not surfaced.
 */
export async function pullSongPrograms(session: NordSession, entry: ProgramEntry, partition: number): Promise<string[]> {
  const reply = await session.withSession(partition, () =>
    session.request(CQryFileGetDependency, [entry.bank, entry.slot]));
  if (reply.status !== 0) throw new NordError(`Song detail query failed (status ${reply.status}) for ${entry.name}`);
  return decodeSongPrograms(reply.payload);
}
