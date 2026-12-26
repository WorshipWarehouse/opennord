// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/download', () => ({ downloadBytes: vi.fn() }));

import { ConvertToMainStage } from './ConvertToMainStage';
import { downloadBytes } from '../../lib/download';
import { ns3SynthFile, ns3SynthPresetFile } from '../../lib/ns3/file.synth';

afterEach(() => {
  cleanup();
  vi.mocked(downloadBytes).mockClear();
});

/** Synchronous no-op sample resolver, so tests do not lazy-load the ~1.3 MB Stage 3 sample catalog. */
const resolveSampleName = () => Promise.resolve(() => undefined);

/**
 * A Stage 3 program that reaches all four report groups:
 *  - B3 organ on → carried notes; organ tone → close note
 *  - synth on, Sample bank with the arpeggiator → pick notes
 *  - Effect 1 set to Piano while Piano is off → dropped note
 */
function programBytes(): Uint8Array {
  return ns3SynthFile({
    'common.slotEnable': 1,
    'organA.enable': 1,
    'organA.model': 0,
    'organA.level': 127,
    'organA.kbZone': 9,
    'pianoA.enable': 0,
    'synthCommonA.enable': 1,
    'synthCommonA.level': 127,
    'synthCommonA.kbZone': 9,
    'synthA.oscBank': 4, // Sample
    'synthA.arpRun': 1,
    'effectsA.fx1Enable': 1,
    'effectsA.fx1Src': 1, // Piano, which is off
    'effectsA.rvbEnable': 0,
    'effectsA.leslieEnable': 0,
  });
}

function presetBytes(): Uint8Array {
  return ns3SynthPresetFile(ns3SynthFile({
    'synthA.oscBank': 0,
    'synthA.oscWave': 2, // Saw
    'synthA.oscConf': 0,
    'synthA.dualOscDetune': 12,
  }));
}

describe('ConvertToMainStage', () => {
  it('renders a Convert to MainStage button', () => {
    render(<ConvertToMainStage kind="program" bytes={programBytes()} name="Boston" resolveSampleName={resolveSampleName} />);
    expect(screen.getByRole('button', { name: /convert to mainstage/i })).toBeInTheDocument();
  });

  it('opens the kit dialog, shows all four report groups, and saves the zip', async () => {
    render(<ConvertToMainStage kind="program" bytes={programBytes()} name="Boston" resolveSampleName={resolveSampleName} />);
    fireEvent.click(screen.getByRole('button', { name: /convert to mainstage/i }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('MainStage kit')).toBeInTheDocument();
    expect(await screen.findByText('Carried over')).toBeInTheDocument();
    expect(screen.getByText('Close match')).toBeInTheDocument();
    expect(screen.getByText('Pick in MainStage')).toBeInTheDocument();
    expect(screen.getByText("Doesn't carry over")).toBeInTheDocument();
    expect(screen.getByText(/This kit has the channel strips, plug-ins and values/i)).toBeInTheDocument();
    expect(screen.getByText(/2 channel strips, 0 effects/)).toBeInTheDocument();

    const save = screen.getByRole('button', { name: /^save$/i });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    expect(downloadBytes).toHaveBeenCalledTimes(1);
    expect(downloadBytes).toHaveBeenCalledWith(expect.any(Uint8Array), 'Boston - MainStage.zip');
    expect(screen.getByText(/Saved Boston - MainStage.zip/)).toBeInTheDocument();
  });

  it('converts a Stage 3 synth preset', async () => {
    render(<ConvertToMainStage kind="preset" bytes={presetBytes()} name="Warm Pad" resolveSampleName={resolveSampleName} />);
    fireEvent.click(screen.getByRole('button', { name: /convert to mainstage/i }));

    expect(await screen.findByText('Carried over')).toBeInTheDocument();
    expect(screen.getByText(/Synth oscillator:/)).toBeInTheDocument();
    expect(screen.getAllByText(/A synth preset holds only the synth settings/i).length).toBeGreaterThan(0);

    const save = screen.getByRole('button', { name: /^save$/i });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    expect(downloadBytes).toHaveBeenCalledWith(expect.any(Uint8Array), 'Warm Pad - MainStage.zip');
  });

  it('still converts when the sample-name catalog cannot load', async () => {
    const failing = () => Promise.reject(new Error('chunk failed'));
    render(<ConvertToMainStage kind="preset" bytes={presetBytes()} name="Warm Pad" resolveSampleName={failing} />);
    fireEvent.click(screen.getByRole('button', { name: /convert to mainstage/i }));

    expect(await screen.findByText('Carried over')).toBeInTheDocument();
    expect(screen.queryByText(/Couldn't convert/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^save$/i })).toBeEnabled();
  });

  it('shows an error and keeps Save off for bytes it cannot read', async () => {
    render(<ConvertToMainStage kind="program" bytes={new Uint8Array(8)} name="Broken" resolveSampleName={resolveSampleName} />);
    fireEvent.click(screen.getByRole('button', { name: /convert to mainstage/i }));

    expect(await screen.findByText(/Couldn't convert:/)).toBeInTheDocument();
    expect(screen.getByText(/could not be read/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
    expect(downloadBytes).not.toHaveBeenCalled();
  });
});
