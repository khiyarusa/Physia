import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CoachMarks } from '../../src/app/CoachMarks';
import { CommandPalette } from '../../src/app/CommandPalette';
import { HelpDialog } from '../../src/app/HelpDialog';
import { resetAttractGuardsForTest } from '../../src/state/activity';
import { createMemoryStorage } from '../../src/state/persistence';
import {
  configureSettingsStorage,
  DEFAULT_SETTINGS,
  useSettingsStore,
  type SettingsPatch,
} from '../../src/state/settings';
import { useToastStore } from '../../src/state/toasts';
import type { CommandHost } from '../../src/ui/command-index';

async function seedSettings(patch: SettingsPatch = {}) {
  const stored = { ...DEFAULT_SETTINGS, ...patch };
  const storage = createMemoryStorage(JSON.stringify(stored));
  configureSettingsStorage(storage);
  await useSettingsStore.getState().hydrateSettings();
}

function makeHost(): CommandHost & {
  openHelp: ReturnType<typeof vi.fn>;
  toggleTheme: ReturnType<typeof vi.fn>;
  openData: ReturnType<typeof vi.fn>;
} {
  const noop = vi.fn();
  return {
    navigate: noop,
    navigateLab: noop,
    navigateMission: noop,
    navigatePreset: noop,
    openSettings: noop,
    openAbout: noop,
    openHelp: vi.fn(),
    toggleTheme: vi.fn(),
    switchLanguage: noop,
    toggleMode: noop,
    toggleReducedMotion: noop,
    toggleAttract: noop,
    toggleDensity: noop,
    openData: vi.fn(),
    addProbe: noop,
    restartTour: noop,
    mode: 'beginner',
    theme: 'light',
    reducedMotion: false,
    attractEnabled: true,
    density: 'comfortable',
    language: 'en',
  };
}

beforeEach(() => {
  useToastStore.setState({ toasts: [] });
  resetAttractGuardsForTest();
  window.localStorage.clear();
});

describe('stage 13 command palette, help and coach marks UI', () => {
  it('searches fa/en/transliteration, ignores IME composition Enter, and opens help with Ctrl+Enter', async () => {
    await seedSettings({ language: 'en' });
    const host = makeHost();
    render(<CommandPalette open onClose={() => undefined} host={host} />);
    const input = screen.getByTestId('palette-input');
    await userEvent.type(input, 'estekak');
    expect(await screen.findByTestId('palette-item-glossary.friction')).toBeInTheDocument();
    fireEvent.compositionStart(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(host.openHelp).not.toHaveBeenCalled();
    fireEvent.compositionEnd(input);
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
    expect(host.openHelp).toHaveBeenCalledWith('friction', undefined);
  });

  it('runs a setting command from the palette and records it as recent', async () => {
    await seedSettings({ language: 'en' });
    const host = makeHost();
    render(<CommandPalette open onClose={() => undefined} host={host} />);
    const input = screen.getByTestId('palette-input');
    await userEvent.type(input, 'toggle theme');
    const item = await screen.findByTestId('palette-item-setting.theme');
    await userEvent.click(item);
    expect(host.toggleTheme).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem('physia.palette.recent.v1')).toContain('setting.theme');
  });

  it('HelpDialog searches glossary, shortcuts and computed quantities and can restart the tour', async () => {
    await seedSettings({ language: 'en' });
    const onRestart = vi.fn();
    render(
      <HelpDialog
        open
        onClose={() => undefined}
        initialTermId="friction"
        onRestartTour={onRestart}
      />,
    );
    expect(screen.getByTestId('help-term-friction')).toBeInTheDocument();
    const search = screen.getByTestId('help-search');
    await userEvent.clear(search);
    await userEvent.type(search, 'momentum');
    expect(await screen.findByTestId('help-term-momentum')).toBeInTheDocument();
    await userEvent.clear(search);
    await userEvent.type(search, 'Command palette');
    expect(screen.getByTestId('help-shortcut-palette')).toBeInTheDocument();
    await userEvent.clear(search);
    await userEvent.type(search, 'body.speed');
    expect(screen.getByTestId('help-quantity-body.speed')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('help-restart-tour'));
    expect(onRestart).toHaveBeenCalledTimes(1);
  });

  it('CoachMarks advances, skips for the session, dismisses permanently and resumes on restart event', async () => {
    await seedSettings({ language: 'en' });
    const { unmount } = render(<CoachMarks />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(screen.getByTestId('coach-mark')).toHaveAttribute('data-step', 'welcome');
    await userEvent.click(screen.getByTestId('coach-next'));
    await waitFor(() => {
      expect(screen.getByTestId('coach-mark')).toHaveAttribute('data-step', 'probe');
    });
    expect(useSettingsStore.getState().settings.onboardingDone).toContain('welcome');
    await userEvent.click(screen.getByTestId('coach-skip'));
    expect(screen.queryByTestId('coach-mark')).not.toBeInTheDocument();
    await act(async () => {
      window.dispatchEvent(new Event('physia:restart-tour'));
    });
    expect(await screen.findByTestId('coach-mark')).toHaveAttribute('data-step', 'welcome');
    await userEvent.click(screen.getByTestId('coach-dismiss'));
    await waitFor(() => {
      expect(useSettingsStore.getState().settings.onboardingDismissed).toBe(true);
    });
    expect(screen.queryByTestId('coach-mark')).not.toBeInTheDocument();
    unmount();
    render(<CoachMarks />);
    expect(screen.queryByTestId('coach-mark')).not.toBeInTheDocument();
  });
});
