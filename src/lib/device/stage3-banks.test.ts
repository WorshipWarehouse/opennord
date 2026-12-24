/**
 * A hardware-free check of the Stage 3 banks OpenNord lists. Only the USB
 * transport is simulated (the real session frames, enumeration, file info,
 * Song-detail reply and CBIN pull all run); the partition map is the Stage 3's
 * firmware order (Program 7, Synth Presets 8, Songs 9) as the registry records
 * it, and the same order clavia-nord-manager browses.
 */
import { describe, it, expect } from 'vitest';
import { NordSession } from './session';
import type { NordTransport } from './transport';
import { MODELS } from '../clavia/partitions';
import { enumeratePresets } from './presets';
import { enumerateSongs, pullSong, pullSongPrograms } from './songs';
import { presetEntriesFromDevice } from '../library/preset-entries';
import { songEntriesFromDevice } from '../library/song-entries';
import { identifyNordFile } from '../clavia/nord-file';
import {
  CQryFileGetDependency, CQryFileInfo, CQryFileIterate, CReqBegin, CReqEnd, CReqFileClose, CReqFileOpen,
  CReqFileRead,
} from './opcodes';
import { decodeReply, encodeMessage } from './protocol';
import { ack, info, iter, status } from './wire-replies';

interface SimFile {
  bank: number;
  slot: number;
  name: string;
  fourcc: string;
  body: Uint8Array;
  /** Present on a Song: the program names its `0x29` detail reply carries. */
  programs?: string[];
}

const bytes = (length: number, fill: number): Uint8Array => new Uint8Array(length).fill(fill);

const SONG_PROGRAMS = ['Opening Organ', 'Pad Layer', 'Wide Strings', 'Lead Line', 'Piano Layer'];
const STAGE3: Record<number, SimFile[]> = {
  8: [ // Synth Presets: 8 banks × 50, `ns3y`
    { bank: 0, slot: 0, name: 'Stage Three Lead', fourcc: 'ns3y', body: bytes(96, 0x11) },
    { bank: 2, slot: 3, name: 'Stage Three Pad', fourcc: 'ns3y', body: bytes(96, 0x22) },
  ],
  9: [ // Songs: 8 banks × 50, `ns3s`
    { bank: 0, slot: 1, name: 'Set One', fourcc: 'ns3s', body: bytes(64, 0x33), programs: SONG_PROGRAMS },
    { bank: 3, slot: 0, name: 'Encore', fourcc: 'ns3s', body: bytes(48, 0x44), programs: ['Grand Piano', 'B3 Organ', 'Pad', 'Strings', 'Lead'] },
  ],
};

const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

/** A `0x29` Song detail reply in the Stage 3 layout (real capture layout). */
function songDetail(bank: number, slot: number, programs: string[]): Uint8Array {
  const out: number[] = [...u32(0), ...u32(bank), ...u32(slot), ...u32(programs.length)];
  programs.forEach((name, i) => {
    const nb = [...new TextEncoder().encode(name)];
    out.push(
      1, 0, 0, 0, 0, 0, 0, 0,             // active flag + 7 zero bytes
      0x07, 0x9c, 0xd5, 0x1e, 0xb5, i, 0, 0, // Programs library id + 7-byte file reference
      nb.length, ...nb,                    // name length + name
      0, 0, 0, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, // NUL + slot trailer
    );
  });
  return new Uint8Array(out);
}

/** A Stage 3 at the USB pipe: answers the FileTransfer opcodes from a fake partition map. */
class SimStage3 implements NordTransport {
  private queue: Uint8Array[] = [];
  private partition: number | undefined;
  constructor(private readonly banks: Record<number, SimFile[]>) {}
  async open(): Promise<void> {}
  async close(): Promise<void> {}
  async bulkIn(): Promise<Uint8Array> {
    const next = this.queue.shift();
    if (!next) throw new Error('SimStage3: nothing to read');
    return next;
  }
  async bulkOut(frame: Uint8Array): Promise<void> {
    const { msgId, words } = decodeReply(frame);
    switch (msgId) {
      case CReqBegin:
        this.partition = words[0];
        this.queue.push(ack(CReqBegin));
        break;
      case CReqEnd:
        this.partition = undefined;
        this.queue.push(ack(CReqEnd));
        break;
      case CQryFileIterate: {
        const [bank, cursor] = words;
        const at = (this.banks[this.partition ?? -1] ?? [])
          .filter((f) => f.bank === bank && (cursor === 0xffffffff || f.slot > cursor))
          .sort((a, b) => a.slot - b.slot);
        if (at.length) this.queue.push(iter(0, bank, at[0].slot));
        else if (bank + 1 >= 8) this.queue.push(iter(2, bank, 0)); // past the last bank
        else this.queue.push(iter(1, bank, 0)); // next bank
        break;
      }
      case CQryFileInfo: {
        const f = this.find(words[0], words[1]);
        this.queue.push(f
          ? info(f.name, f.body.length, { fourcc: f.fourcc, version: 300 })
          : status(CQryFileInfo, 1));
        break;
      }
      case CQryFileGetDependency: {
        const f = this.find(words[0], words[1]);
        this.queue.push(f?.programs
          ? encodeMessage(CQryFileGetDependency | 1, [], songDetail(f.bank, f.slot, f.programs))
          : status(CQryFileGetDependency, 1));
        break;
      }
      case CReqFileOpen:
        this.queue.push(this.find(words[0], words[1]) ? ack(CReqFileOpen) : status(CReqFileOpen, 1));
        break;
      case CReqFileRead: {
        const [bank, slot, offset, want] = words;
        const f = this.find(bank, slot);
        const chunk = f ? f.body.subarray(offset, Math.min(offset + want, f.body.length)) : new Uint8Array(0);
        // FileRead reply: five header words (status, bank, slot, 0, size), then the bytes.
        this.queue.push(encodeMessage(CReqFileRead | 1, [0, bank, slot, 0, chunk.length], chunk));
        break;
      }
      case CReqFileClose:
        this.queue.push(ack(CReqFileClose));
        break;
      default:
        throw new Error(`SimStage3: unexpected request 0x${msgId.toString(16)}`);
    }
  }
  private find(bank: number, slot: number): SimFile | undefined {
    return (this.banks[this.partition ?? -1] ?? []).find((f) => f.bank === bank && f.slot === slot);
  }
}

/** A Stage 3 session with its Program partition where the connect probe puts it (7). */
function stage3Session(): NordSession {
  const session = new NordSession(new SimStage3(STAGE3));
  session.programPartition = 7;
  return session;
}

describe('Stage 3 banks on a simulated Nord', () => {
  it('lists the Synth Presets bank at partition 8 as .ns3y / Stage 3', async () => {
    const groups = await enumeratePresets(stage3Session(), MODELS['stage-3']);
    expect(groups.map((g) => [g.kind, g.partition])).toEqual([['synth-preset', 8]]);
    expect(groups[0].entries.map((e) => [e.name, e.bank, e.slot, e.fourcc])).toEqual([
      ['Stage Three Lead', 0, 0, 'ns3y'], ['Stage Three Pad', 2, 3, 'ns3y'],
    ]);
    const rows = presetEntriesFromDevice(groups);
    expect(rows.map((r) => [r.id, r.name, r.slot, r.typeLabel, r.generation, r.partition])).toEqual([
      ['nord-preset:8:A:11', 'Stage Three Lead', 'A:11', '.ns3y', 'Stage 3', 8],
      ['nord-preset:8:C:14', 'Stage Three Pad', 'C:14', '.ns3y', 'Stage 3', 8],
    ]);
  });

  it('lists the Songs bank at partition 9 as .ns3s / Stage 3', async () => {
    const listing = await enumerateSongs(stage3Session(), MODELS['stage-3']);
    expect(listing?.partition).toBe(9);
    expect(listing?.entries.map((e) => [e.name, e.bank, e.slot, e.fourcc])).toEqual([
      ['Set One', 0, 1, 'ns3s'], ['Encore', 3, 0, 'ns3s'],
    ]);
    const rows = songEntriesFromDevice(listing);
    expect(rows.map((r) => [r.id, r.name, r.slot, r.typeLabel, r.generation, r.partition])).toEqual([
      ['nord-song:9:A:12', 'Set One', 'A:12', '.ns3s', 'Stage 3', 9],
      ['nord-song:9:D:11', 'Encore', 'D:11', '.ns3s', 'Stage 3', 9],
    ]);
  });

  it('reads the five programs of a Song from its detail query', async () => {
    const session = stage3Session();
    const listing = await enumerateSongs(session, MODELS['stage-3']);
    const song = listing!.entries[0];
    expect(await pullSongPrograms(session, song, listing!.partition)).toEqual(SONG_PROGRAMS);
  });

  it('pulls a Song as a CBIN .ns3s file', async () => {
    const session = stage3Session();
    const listing = await enumerateSongs(session, MODELS['stage-3']);
    const song = listing!.entries[0];
    const file = await pullSong(session, song, listing!.partition);
    expect(identifyNordFile(file)).toMatchObject({ recognized: true, tag: 'ns3s', kind: 'song', modelId: 'stage-3' });
    expect(file.length).toBe(44 + song.sizeBytes); // 44-byte CBIN header + the Song record
  });
});
