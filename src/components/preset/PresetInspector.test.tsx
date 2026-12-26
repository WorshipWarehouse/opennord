// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CapabilitiesProvider } from '@/lib/capabilities/CapabilitiesContext';
import { localAuth } from '@/lib/capabilities/defaults';
import { buildCbinHeader } from '@/lib/clavia/cbin';
import type { PresetEntry } from '@/lib/library/preset-entries';

const navigate = vi.fn();
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));
vi.mock('@/lib/device/presets', () => ({ pullPreset: vi.fn() }));

import { pullPreset } from '@/lib/device/presets';
import type { NordSession } from '@/lib/device/session';
import { ns3SynthFile, ns3SynthPresetFile } from '@/lib/ns3/file.synth';
import { PresetInspector } from './PresetInspector';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

// A header-only Stage 3 synth preset: recognized by the Stage 3 reader, whose body is too short to draw (the panel says so).
const bytes = buildCbinHeader({ formatType: 1, tag: 'ns3y', bank: 0, location: 0, category: 0, versionRaw: 300 });
const file: PresetEntry = { id: 'folder:Lead.ns3y', name: 'Lead', source: 'local', kind: 'synth-preset', bytes };
const onNord: PresetEntry = { id: 'nord-preset:2:A:1', name: 'Lead', source: 'nord', kind: 'synth-preset', slot: 'A:1' };
const onNordDevice: PresetEntry = {
  ...onNord, id: 'nord-preset:8:A:1', partition: 8, typeLabel: '.ns3y', generation: 'Stage 3',
  device: { bank: 0, slot: 0, name: 'Lead', categoryId: 0, version: 300, sizeBytes: 100, fourcc: 'ns3y' },
};
const fakeSession = {} as NordSession;
const NOT_LAID_OUT = /can.t open this Nord Stage 3 synth preset/i;
/** A laid-out Stage 3 synth preset body, as pulled off the Nord: the synth card draws from it. */
const synthPreset = ns3SynthPresetFile(ns3SynthFile({ 'synthA.oscBank': 0, 'synthA.oscWave': 1, 'synthA.fltType': 1 }));
const SYNTH_CARD_NOTE = /A Nord Stage 3 synth preset holds the synth.s own settings/i;
const community = { community: { available: true }, auth: { ...localAuth, available: true } };
/** The desktop app with the community turned on: browsing, but no way to sign in. */
const browseOnly = { community: { available: true, optIn: { on: true, set: () => {} } } };

describe('PresetInspector', () => {
  it('offers Convert to MainStage for a readable Stage 3 synth preset, not for one it cannot open', () => {
    render(<PresetInspector entry={{ ...file, id: 'folder:Pad.ns3y', name: 'Pad', bytes: synthPreset }} session={null} />);
    expect(screen.getByRole('button', { name: 'Convert to MainStage' })).toBeInTheDocument();
    cleanup();
    render(<PresetInspector entry={file} session={null} />);
    expect(screen.queryByRole('button', { name: 'Convert to MainStage' })).not.toBeInTheDocument();
  });

  it('shares a preset file to the community, opening the share form on it', () => {
    render(<CapabilitiesProvider value={community}><PresetInspector entry={file} session={null} /></CapabilitiesProvider>);
    fireEvent.keyDown(screen.getByRole('button', { name: 'More actions' }), { key: 'Enter' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Share to community' }));
    expect(navigate).toHaveBeenCalledWith({ to: '/community/share', search: { item: 'folder:Lead.ns3y' } });
  });

  it('offers no sharing for a preset still on the Nord, or without the community', () => {
    render(<CapabilitiesProvider value={community}><PresetInspector entry={onNord} session={null} /></CapabilitiesProvider>);
    expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument();
    cleanup();
    render(<PresetInspector entry={file} session={null} />);
    expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument();
  });

  it('offers no sharing where there is no way to sign in', () => {
    render(<CapabilitiesProvider value={browseOnly}><PresetInspector entry={file} session={null} /></CapabilitiesProvider>);
    expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument();
  });

  it('fetches a cloud-only preset when shown, and says so meanwhile', () => {
    const read = vi.fn();
    const entry: PresetEntry = { id: 'cloud:y1', name: 'Fat Lead', source: 'cloud', kind: 'synth-preset', fingerprint: 'y1', sources: ['cloud'] };
    const { rerender } = render(<PresetInspector entry={entry} session={null} cloud={{ read, failed: new Map() }} />);
    expect(read).toHaveBeenCalledWith('y1');
    expect(screen.getByText(/fetching from the cloud/i)).toBeInTheDocument();
    rerender(<PresetInspector entry={entry} session={null} cloud={{ read, failed: new Map() }} />);
    expect(read).toHaveBeenCalledTimes(1);
  });
  it('says why a cloud preset could not be fetched, and fetches again only on Try again', () => {
    const read = vi.fn();
    const entry: PresetEntry = { id: 'cloud:y1', name: 'Fat Lead', source: 'cloud', kind: 'synth-preset', fingerprint: 'y1', sources: ['cloud'] };
    render(<PresetInspector entry={entry} session={null} cloud={{ read, failed: new Map([['y1', 'timeout']]) }} />);
    expect(read).not.toHaveBeenCalled();
    expect(screen.getByText(/timeout/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(read).toHaveBeenCalledWith('y1');
  });
  it('offers Keep a copy for a cloud-only preset that has been fetched, and Share only with a local copy', () => {
    const onKeep = vi.fn();
    const entry: PresetEntry = { id: 'cloud:y1', name: 'Fat Lead', source: 'cloud', kind: 'synth-preset', fingerprint: 'y1', sources: ['cloud'], bytes };
    render(<CapabilitiesProvider value={community}><PresetInspector entry={entry} session={null} onKeepCopy={onKeep} /></CapabilitiesProvider>);
    fireEvent.keyDown(screen.getByRole('button', { name: 'More actions' }), { key: 'Enter' });
    expect(screen.queryByRole('menuitem', { name: 'Share to community' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Keep a copy' }));
    expect(onKeep).toHaveBeenCalledTimes(1);
  });
  it('reads a preset on the Nord when it is opened, and draws its synth card once the bytes arrive', async () => {
    vi.mocked(pullPreset).mockResolvedValueOnce(synthPreset);
    render(<PresetInspector entry={onNordDevice} session={fakeSession} />);
    expect(pullPreset).toHaveBeenCalledWith(fakeSession, onNordDevice.device, 8);
    expect(await screen.findByText(SYNTH_CARD_NOTE)).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText(NOT_LAID_OUT)).not.toBeInTheDocument();
    expect(pullPreset).toHaveBeenCalledTimes(1);
  });

  it('says it is reading while the Nord has not answered yet', () => {
    vi.mocked(pullPreset).mockReturnValueOnce(new Promise<Uint8Array>(() => {}));
    render(<PresetInspector entry={onNordDevice} session={fakeSession} />);
    expect(screen.getByRole('status')).toHaveTextContent(/reading this preset from your nord/i);
  });

  it('says when a preset could not be read from the Nord, and reads it again only on Try again', async () => {
    vi.mocked(pullPreset).mockRejectedValueOnce(new Error('FileOpen failed (status 1)')).mockResolvedValueOnce(bytes);
    render(<PresetInspector entry={onNordDevice} session={fakeSession} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/FileOpen failed/);
    expect(pullPreset).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(NOT_LAID_OUT)).toBeInTheDocument();
    expect(pullPreset).toHaveBeenCalledTimes(2);
  });

  it('does not read from the Nord for a preset that already has bytes, or with no Nord connected', () => {
    render(<PresetInspector entry={file} session={fakeSession} />);
    cleanup();
    render(<PresetInspector entry={onNordDevice} session={null} />);
    expect(pullPreset).not.toHaveBeenCalled();
    expect(screen.getByText(/recognized but not opened in detail/i)).toBeInTheDocument();
  });

  it('shares the local copy of a merged preset, and says where it is found', () => {
    const merged: PresetEntry = { ...file, fingerprint: 'y1', sources: ['local', 'cloud'], members: [{ id: file.id, source: 'local', name: 'Lead' }, { id: 'cloud:y1', source: 'cloud', name: 'Lead' }] };
    render(<CapabilitiesProvider value={community}><PresetInspector entry={merged} session={null} /></CapabilitiesProvider>);
    expect(screen.getByText(/Local · Cloud/)).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('button', { name: 'More actions' }), { key: 'Enter' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Share to community' }));
    expect(navigate).toHaveBeenCalledWith({ to: '/community/share', search: { item: 'folder:Lead.ns3y' } });
  });
});
