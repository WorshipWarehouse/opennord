import { useEffect, useRef, useState } from 'react';
import type { SongEntry } from '@/lib/library/song-entries';
import { SOURCE_LABEL } from '@/lib/library/types';
import { Button } from '@/components/ui';
import { pullSong, pullSongPrograms } from '@/lib/device/songs';
import { downloadBytes } from '@/lib/download';
import { safeFilename } from '@/lib/ns4/bundle';
import type { NordSession } from '@/lib/device/session';
import type { ProgramEntry } from '@/lib/device/transfer';
import { getErrorMessage } from '../../lib/errors';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { ItemActions } from '../library/ItemActions';
import { IdentityLcd } from '@/components/program/widgets';

/**
 * Song detail: a Stage 3 Song on the connected Nord. Opening it reads the
 * programs the Song references off the keyboard (the device's `0x28` detail
 * query — five names, read-only); Save pulls the `.ns3s` file. A referenced
 * program that is in the Programs list is a link to its page, where the sound
 * can be seen, saved or converted.
 */
export function SongInspector({ entry, session, programLinks }: {
  entry: SongEntry;
  session: NordSession | null;
  /** Programs the Programs list can open on this Nord: lowercased names, and how to open one. */
  programLinks?: { names: ReadonlySet<string>; open: (name: string) => void };
}) {
  const { busy, error, run } = useAsyncAction();

  // A Song on the Nord has no program list until it is read off the keyboard.
  // Opening it reads the list once (a failed read waits for Try again).
  const device = entry.device;
  const partition = entry.partition;
  const canRead = device !== undefined && partition !== undefined && session !== null;
  const [pulled, setPulled] = useState<{ id: string; names: string[] } | null>(null);
  const [readError, setReadError] = useState<{ id: string; message: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const names = pulled?.id === entry.id ? pulled.names : undefined;
  const errorForEntry = readError?.id === entry.id ? readError.message : undefined;
  // One detail query per open, even when React runs the effect twice in
  // development (StrictMode); Try again starts a new one.
  const jobRef = useRef<{
    id: string; session: NordSession; device: ProgramEntry; partition: number; retry: number; promise: Promise<string[]>;
  } | null>(null);

  useEffect(() => {
    if (!canRead || !device || partition === undefined || !session) return;
    let live = true;
    const id = entry.id;
    const prev = jobRef.current;
    const job = prev && prev.id === id && prev.session === session && prev.device === device
      && prev.partition === partition && prev.retry === retry
      ? prev
      : { id, session, device, partition, retry, promise: pullSongPrograms(session, device, partition) };
    jobRef.current = job;
    setReadError(null);
    job.promise
      .then((list) => { if (live) setPulled({ id, names: list }); })
      .catch((e: unknown) => { if (live) setReadError({ id, message: getErrorMessage(e) }); });
    return () => { live = false; };
  }, [canRead, device, partition, session, entry.id, retry]);

  async function download() {
    if (busy) return;
    await run(async () => {
      if (!device || partition === undefined || !session) throw new Error('Connect your Nord Stage 3 to save this song.');
      const bytes = await pullSong(session, device, partition);
      downloadBytes(bytes, `${safeFilename(entry.name)}.ns3s`);
    }, (e) => `Couldn't save ${entry.name}: ${getErrorMessage(e)}`);
  }

  const where = [SOURCE_LABEL[entry.source], entry.slot].filter(Boolean).join(' · ');
  // Only promise a way forward when at least one referenced program is linked.
  const linked = names?.some((name) => programLinks?.names.has(name.toLowerCase())) ?? false;

  return (
    <div className="ps max-w-[960px]">
      <div className="ps-hd">
        <div className="ps-hd-id">
          <IdentityLcd name={entry.name} lines={[`Stage 3 Song · ${where}`]} />
        </div>
        <ItemActions save={{ onSave: () => void download(), busy }} />
      </div>
      {error && <p className="ps-sub on-error">{error}</p>}

      <section className="ps-panel">
        <div className="ps-panel-lbl">Programs in this song</div>
        {!canRead ? (
          <p className="ps-sub">Connect your Nord Stage 3 to read this song’s programs.</p>
        ) : errorForEntry ? (
          <div className="ps-sub">
            <p role="alert" className="m-0 mb-2">Couldn’t read this song’s programs from your Nord: {errorForEntry}</p>
            <Button variant="secondary" onClick={() => setRetry((n) => n + 1)}>Try again</Button>
          </div>
        ) : names === undefined ? (
          <p role="status" className="ps-sub">Reading this song’s programs from your Nord…</p>
        ) : names.length === 0 ? (
          <p className="ps-sub">This song lists no programs.</p>
        ) : (
          <>
            <ol className="m-0 flex list-none flex-col gap-1 p-0">
              {names.map((name, i) => {
                const canOpen = programLinks?.names.has(name.toLowerCase()) ?? false;
                return (
                  <li key={`${i}:${name}`} className="flex items-baseline gap-2 text-[13px] text-ink">
                    <span className="w-4 flex-none text-right font-mono text-[10px] text-muted">{i + 1}</span>
                    {canOpen ? (
                      <button
                        type="button"
                        className="cursor-pointer border-0 bg-transparent p-0 text-left text-[13px] font-semibold text-accent-bright underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
                        onClick={() => programLinks?.open(name)}
                      >
                        {name}
                      </button>
                    ) : <span>{name}</span>}
                  </li>
                );
              })}
            </ol>
            <p className="ps-sub">
              {linked
                ? <>
                    These programs are on your Nord. Open a linked program in <strong>Programs</strong> to see
                    its sound, save it, or convert it.
                  </>
                : <>
                    None of these programs are in the Programs list on this Nord. They may have been renamed or
                    replaced since this song was saved.
                  </>}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
