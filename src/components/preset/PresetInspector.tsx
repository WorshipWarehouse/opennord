import { useEffect, useRef, useState } from 'react';
import { presetFilename, type PresetEntry } from '@/lib/library/preset-entries';
import { copyHere, foundOn } from '@/lib/library/found-on';
import { SOURCE_LABEL } from '@/lib/library/types';
import { useCloudRead, type CloudSnapshotState } from '@/lib/library/CloudSnapshotContext';
import { Button } from '@/components/ui';
import { pullPreset } from '@/lib/device/presets';
import { downloadBytes } from '@/lib/download';
import type { NordSession } from '@/lib/device/session';
import type { ProgramEntry } from '@/lib/device/transfer';
import { getErrorMessage } from '../../lib/errors';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { ItemActions } from '../library/ItemActions';
import { IdentityLcd } from '@/components/program/widgets';
import { PresetPanel } from './PresetPanel';
import { useCanShareToCommunity, useShareToCommunity } from '@/components/shell/useShareToCommunity';

const KIND_LABEL: Record<PresetEntry['kind'], string> = {
  'organ-preset': 'Organ preset', 'piano-preset': 'Piano preset', 'synth-preset': 'Synth preset',
};

/** Preset detail: for a preset with bytes we have — on this computer, or read
 *  off the Nord when it is opened — the sound drawn as its engine panel (the
 *  Program view's cards), or as its model's synth card for a Stage 3 / Stage 2
 *  synth preset; otherwise metadata + download. */
export function PresetInspector({ entry, session, cloud, onKeepCopy }: {
  entry: PresetEntry;
  session: NordSession | null;
  /** The cloud source, to fetch a preset found only there. */
  cloud?: Pick<CloudSnapshotState, 'read' | 'failed'>;
  /** Keep a copy in OpenNord's own storage; given for a preset with no copy on this computer. */
  onKeepCopy?: () => void;
}) {
  const { busy, error, run } = useAsyncAction();
  // Sharing is a build-injected route: offered where the community is there, for
  // a preset that's a file of yours (one still on the Nord or in the cloud isn't, until it's kept).
  const here = copyHere(entry);
  const shareable = useCanShareToCommunity() && entry.bytes ? here : undefined;
  const share = useShareToCommunity();
  // A cloud-only preset is fetched when it's shown; a fetch that failed waits for Try again.
  const cloudRead = useCloudRead(entry, cloud);

  // A preset still on the Nord has no bytes until it is read off the keyboard.
  // Opening it reads it once into the panel (a failed read waits for Try again);
  // Save then uses the bytes already read.
  const device = entry.device;
  const partition = entry.partition;
  const needsPull = entry.bytes === undefined && device !== undefined && partition !== undefined && session !== null;
  const [pulled, setPulled] = useState<{ id: string; bytes: Uint8Array } | null>(null);
  const [readError, setReadError] = useState<{ id: string; message: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const pulledBytes = pulled?.id === entry.id ? pulled.bytes : undefined;
  const errorForEntry = readError?.id === entry.id ? readError.message : undefined;
  // The read under way (or done) for this preset: one pull per open, even when
  // React runs the effect twice in development (StrictMode); Try again starts a new one.
  const jobRef = useRef<{
    id: string; session: NordSession; device: ProgramEntry; partition: number; retry: number; promise: Promise<Uint8Array>;
  } | null>(null);

  useEffect(() => {
    if (!needsPull || !device || partition === undefined || !session) return;
    let live = true;
    const id = entry.id;
    const prev = jobRef.current;
    const job = prev && prev.id === id && prev.session === session && prev.device === device
      && prev.partition === partition && prev.retry === retry
      ? prev
      : { id, session, device, partition, retry, promise: pullPreset(session, device, partition) };
    jobRef.current = job;
    setReadError(null);
    job.promise
      .then((bytes) => { if (live) setPulled({ id, bytes }); })
      .catch((e: unknown) => { if (live) setReadError({ id, message: getErrorMessage(e) }); });
    return () => { live = false; };
  }, [needsPull, device, partition, session, entry.id, retry]);

  async function download() {
    if (busy) return;
    await run(async () => {
      const bytes = entry.bytes ?? pulledBytes
        ?? (device && partition !== undefined && session ? await pullPreset(session, device, partition) : null);
      if (!bytes) throw new Error(entry.source === 'cloud' ? 'it hasn’t arrived from the cloud yet.' : 'Connect your Nord to save this preset.');
      downloadBytes(bytes, presetFilename(entry, bytes));
    }, (e) => `Couldn't save ${entry.name}: ${getErrorMessage(e)}`);
  }

  // Everywhere it is found, the slot after "On Nord"; a plain local preset still reads as a file.
  const sources = foundOn(entry);
  const where = sources.length === 1 && sources[0] === 'local' ? 'Local file'
    : sources.map((s) => (s === 'nord' && entry.slot ? `${SOURCE_LABEL[s]} · ${entry.slot}` : SOURCE_LABEL[s])).join(' · ');

  return (
    // The Library page now uses the window's width (ui.css); a preset is one
    // or two cards and a parameter table, which read best at the old width.
    <div className="ps max-w-[960px]">
      <div className="ps-hd">
        <div className="ps-hd-id">
          <IdentityLcd name={entry.name} lines={[`${KIND_LABEL[entry.kind]} · ${where}`]} />
        </div>
        <ItemActions
          save={{ onSave: () => void download(), busy }}
          more={[
            ...(shareable ? [{ label: 'Share to community', onSelect: () => share(shareable.id) }] : []),
            ...(onKeepCopy ? [{ label: 'Keep a copy', onSelect: onKeepCopy }] : []),
          ]}
        />
      </div>
      {error && <p className="ps-sub on-error">{error}</p>}

      {cloudRead.fingerprint ? (
        cloudRead.failed !== undefined ? (
          <div className="ps-sub">
            <p role="alert" className="m-0 mb-2">Couldn’t fetch it from the cloud: {cloudRead.failed}</p>
            <Button variant="secondary" onClick={cloudRead.retry}>Try again</Button>
          </div>
        ) : <p role="status" className="ps-sub">Fetching from the cloud…</p>
      ) : needsPull && errorForEntry ? (
        <div className="ps-sub">
          <p role="alert" className="m-0 mb-2">Couldn’t read this preset from your Nord: {errorForEntry}</p>
          <Button variant="secondary" onClick={() => setRetry((n) => n + 1)}>Try again</Button>
        </div>
      ) : needsPull && !pulledBytes ? (
        <p role="status" className="ps-sub">Reading this preset from your Nord…</p>
      ) : <PresetPanel bytes={entry.bytes ?? pulledBytes} name={entry.name} />}
    </div>
  );
}
