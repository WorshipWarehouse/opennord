import { useState } from 'react';
import {
  convertNs3PresetToMainStage,
  convertNs3ProgramToMainStage,
  type MainStageKit,
} from '../../lib/mainstage/kit';
import { GROUP_TITLE, type MainStageGroup, type MainStageNote } from '../../lib/mainstage/types';
import { downloadBytes } from '../../lib/download';
import { getErrorMessage } from '../../lib/errors';
import { Button, Dialog, SectionLabel } from '../ui';

export type MainStageSampleNameResolver = (id: number, variation?: number) => string | undefined;

/** Resolve factory sample names from the Stage 3 catalog; loaded lazily so its ~1.3 MB only pulls when a conversion runs. */
async function makeSampleNameResolver(): Promise<MainStageSampleNameResolver> {
  const { resolveSample } = await import('../../lib/ns3/library/service');
  return (id: number, variation?: number) => {
    const r = resolveSample(id, variation ?? 0);
    if (!r) return undefined;
    return r.version ? `${r.name} ${r.version}` : r.name;
  };
}

export interface ConvertToMainStageProps {
  /** A Stage 3 program (`.ns3f` / `.ns3l`) or a Stage 3 synth preset (`.ns3y`). */
  kind: 'program' | 'preset';
  bytes: Uint8Array;
  name?: string;
  /** Test seam: inject a sample-name resolver instead of lazy-loading the Stage 3 catalog. */
  resolveSampleName?: () => Promise<MainStageSampleNameResolver>;
}

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; kit: MainStageKit }
  | { kind: 'error'; msg: string };

const GROUPS: MainStageGroup[] = ['carried', 'close', 'pick', 'dropped'];

function groupNotes(notes: MainStageNote[]): Map<MainStageGroup, MainStageNote[]> {
  const map = new Map<MainStageGroup, MainStageNote[]>();
  for (const n of notes) {
    const arr = map.get(n.group) ?? [];
    arr.push(n);
    map.set(n.group, arr);
  }
  return map;
}

/**
 * "Convert to MainStage" — builds a MainStage kit for a Stage 3 program or
 * synth preset: a build sheet (README.md), a `.mainstage.json` plan, packed as a
 * zip. MainStage cannot open Nord files, so the kit lists the channel strips,
 * plug-ins and values to rebuild the sound in MainStage. The report in the
 * dialog says what carried over and what to check by ear.
 */
export function ConvertToMainStage({ kind, bytes, name, resolveSampleName }: ConvertToMainStageProps) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  async function handleOpen() {
    setOpen(true);
    setSaveMsg(null);
    setStatus({ kind: 'loading' });
    try {
      // Sample names are a nicety for the report: if the catalog cannot load, convert without them.
      let resolve: MainStageSampleNameResolver = () => undefined;
      try {
        resolve = await (resolveSampleName ?? makeSampleNameResolver)();
      } catch {
        resolve = () => undefined;
      }
      const opts = { ...(name ? { name } : {}), sampleName: resolve };
      const kit = kind === 'program'
        ? convertNs3ProgramToMainStage(bytes, opts)
        : convertNs3PresetToMainStage(bytes, opts);
      setStatus({ kind: 'ready', kit });
    } catch (e) {
      setStatus({ kind: 'error', msg: getErrorMessage(e) });
    }
  }

  function handleSave() {
    if (status.kind !== 'ready') return;
    downloadBytes(status.kit.zip, status.kit.suggestedFilename);
    setSaveMsg(`Saved ${status.kit.suggestedFilename}`);
  }

  const kit = status.kind === 'ready' ? status.kit : null;
  const grouped = kit ? groupNotes(kit.plan.notes) : null;

  return (
    <>
      <Button
        variant="secondary"
        aria-label="Convert to MainStage"
        disabled={status.kind === 'loading'}
        onClick={() => void handleOpen()}
      >
        Convert to MainStage
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="MainStage kit"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleSave} disabled={status.kind !== 'ready'}>Save</Button>
          </>
        }
      >
        {status.kind === 'loading' && <p>Building the kit…</p>}
        {status.kind === 'error' && (
          <p style={{ color: 'var(--warn)' }}>{"Couldn't convert:"} {status.msg}</p>
        )}
        {kit && grouped && (
          <div>
            <p style={{ marginTop: 0 }}>
              MainStage cannot open Nord files. This kit has the channel strips, plug-ins and values to rebuild
              {' '}<strong>{kit.plan.patch.name}</strong> in MainStage, as a build sheet (<code>README.md</code>) and a
              plan file. Save the zip, then follow <code>README.md</code> in MainStage.
            </p>
            <p style={{ color: 'var(--dim)' }}>
              {kit.plan.layers.length} channel {kit.plan.layers.length === 1 ? 'strip' : 'strips'}, {kit.plan.effects.length} effect{kit.plan.effects.length === 1 ? '' : 's'}.
            </p>
            {GROUPS.map((group) => {
              const notes = grouped.get(group);
              if (!notes || notes.length === 0) return null;
              return (
                <div key={group} style={{ marginBottom: 16 }}>
                  <SectionLabel>{GROUP_TITLE[group]}</SectionLabel>
                  <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                    {notes.map((n, i) => (
                      <li key={`${n.field}-${i}`}>
                        <strong>{n.field}:</strong> {n.text}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            {kit.plan.patch.notes.length > 0 && (
              <p style={{ color: 'var(--dim)', marginTop: 12 }}>{kit.plan.patch.notes.join(' ')}</p>
            )}
          </div>
        )}
        {saveMsg && <p style={{ color: 'var(--ink)', marginTop: 12 }}>&#x2713; {saveMsg}</p>}
      </Dialog>
    </>
  );
}
