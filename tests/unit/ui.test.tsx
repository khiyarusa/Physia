import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../../src/app/AppShell';
import { CapabilityGate } from '../../src/app/CapabilityGate';
import { ErrorBoundary } from '../../src/app/ErrorBoundary';
import { RELEASES_URL } from '../../src/config/app';
import {
  Button,
  Dialog,
  SegmentedControl,
  Slider,
  ToastViewport,
  Tooltip,
} from '../../src/design/components';
import { createMemoryStorage } from '../../src/state/persistence';
import {
  configureSettingsStorage,
  DEFAULT_SETTINGS,
  useSettingsStore,
  type SettingsPatch,
} from '../../src/state/settings';
import { useToastStore } from '../../src/state/toasts';
import type { Capabilities } from '../../src/platform/capabilities';

const CAPABLE: Capabilities = {
  webgl2: true,
  webgpu: false,
  maxTextureSize: 16_384,
  deviceMemoryGb: 8,
  hardwareConcurrency: 8,
  prefersReducedMotion: false,
  rendererString: 'NVIDIA GeForce GTX 1660',
};

async function seedSettings(patch: SettingsPatch | null = null) {
  const stored = patch ? { ...DEFAULT_SETTINGS, ...patch } : null;
  const storage = createMemoryStorage(stored ? JSON.stringify(stored) : null);
  configureSettingsStorage(storage);
  await useSettingsStore.getState().hydrateSettings();
  return storage;
}

function renderShell(options?: {
  capabilities?: Capabilities;
  openExternal?: (url: string) => Promise<void>;
}) {
  const capabilities = options?.capabilities ?? CAPABLE;
  const openExternal = options?.openExternal ?? vi.fn(async () => undefined);
  return render(
    <CapabilityGate capabilities={capabilities}>
      <AppShell capabilities={capabilities} appVersion="2.0.0" openExternal={openExternal} />
    </CapabilityGate>,
  );
}

beforeEach(() => {
  useToastStore.setState({ toasts: [] });
});

describe('App shell', () => {
  it('shows exactly three home choices with the creator corner', async () => {
    await seedSettings({ language: 'en', theme: 'light' });
    renderShell();
    expect(screen.getByTestId('home')).toBeInTheDocument();
    const choices = screen.getAllByTestId(/^home-choice-/);
    expect(choices).toHaveLength(3);
    expect(screen.getByTestId('home-choice-play')).toHaveTextContent('Play');
    expect(screen.getByTestId('home-choice-learn')).toHaveTextContent('Learn');
    expect(screen.getByTestId('home-choice-build')).toHaveTextContent('Build');
    expect(screen.getByText('Amin')).toBeInTheDocument();
    expect(screen.getByText('@mozrd')).toBeInTheDocument();
    expect(screen.getByText('@angosht0')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-region')).toBeInTheDocument();
  });

  it('opens curriculum paths on Learn and returns home', async () => {
    await seedSettings({ language: 'en' });
    const user = userEvent.setup();
    renderShell();
    await user.click(screen.getByTestId('home-choice-learn'));
    expect(await screen.findByTestId('learn-stage', {}, { timeout: 15000 })).toBeInTheDocument();
    expect(screen.getByTestId('learn-paths')).toBeInTheDocument();
    expect(screen.getByTestId('learn-path-school')).toBeInTheDocument();
    expect(screen.getByTestId('learn-path-university')).toBeInTheDocument();
    expect(screen.getByTestId('learn-path-curious')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Home' }));
    expect(screen.getByTestId('home')).toBeInTheDocument();
  }, 30000);

  it('switches fa/en live and mirrors document direction', async () => {
    await seedSettings({ language: 'en' });
    const user = userEvent.setup();
    renderShell();
    const before = screen.getByRole('heading', { level: 1 }).textContent;
    await user.click(screen.getByRole('button', { name: /Switch between Persian and English/ }));
    await waitFor(() => {
      expect(document.documentElement.lang).toBe('fa');
      expect(document.documentElement.dir).toBe('rtl');
      expect(screen.getByRole('heading', { level: 1 }).textContent).not.toBe(before);
    });
    expect(useSettingsStore.getState().settings.language).toBe('fa');
  });

  it('opens Settings, updates theme and closes with Escape', async () => {
    await seedSettings({ language: 'en', theme: 'light' });
    const user = userEvent.setup();
    renderShell();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Settings' });
    expect(within(dialog).getByText('Graphics quality')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('radio', { name: 'Dark' }));
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Settings' })).not.toBeInTheDocument();
  });

  it('opens About with version, license, privacy, and creator links', async () => {
    await seedSettings({ language: 'en' });
    const openExternal = vi.fn(async () => undefined);
    const user = userEvent.setup();
    renderShell({ openExternal });
    await user.click(screen.getByRole('button', { name: 'About' }));
    const dialog = await screen.findByRole('dialog', { name: 'About Physia' });
    expect(within(dialog).getByText('Version 2.0.0')).toBeInTheDocument();
    expect(within(dialog).getByText('License: MIT')).toBeInTheDocument();
    expect(await within(dialog).findByTestId('about-content-summary')).toHaveTextContent(
      /95 lab experiments, 27 missions/,
    );
    expect(within(dialog).getByText(/no telemetry/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /Telegram/ }));
    expect(openExternal).toHaveBeenCalledWith('https://t.me/mozrd');
    await user.click(within(dialog).getByTestId('about-check-releases'));
    expect(openExternal).toHaveBeenCalledWith(RELEASES_URL);
  });

  it('opens the command palette with Ctrl+K and lists only real actions', async () => {
    await seedSettings({ language: 'en' });
    const user = userEvent.setup();
    renderShell();
    await user.keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Command palette' });
    const options = within(dialog).getAllByRole('option');
    expect(options.length).toBeGreaterThanOrEqual(8);
    const input = within(dialog).getByRole('combobox');
    await user.type(input, 'about');
    const aboutOption = within(dialog).getByTestId('palette-item-setting.about');
    expect(aboutOption).toBeInTheDocument();
    await user.click(aboutOption);
    expect(await screen.findByRole('dialog', { name: 'About Physia' })).toBeInTheDocument();
  });

  it('asks for language on first run and stores only after confirmation', async () => {
    const storage = await seedSettings(null);
    expect(useSettingsStore.getState().confirmed).toBe(false);
    expect(storage.writes()).toBe(0);
    const user = userEvent.setup();
    renderShell();
    const dialog = await screen.findByRole('dialog', { name: 'Choose your language' });
    await user.click(within(dialog).getByRole('button', { name: 'فارسی' }));
    await waitFor(() => expect(useSettingsStore.getState().confirmed).toBe(true));
    expect(storage.writes()).toBe(1);
    expect(JSON.parse(storage.value() ?? '{}').language).toBe('fa');
    await waitFor(() => expect(document.documentElement.dir).toBe('rtl'));
  });

  it('does not leak matchMedia listeners across rapid theme toggling', async () => {
    let active = 0;
    const listeners = new Set<() => void>();
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: (_event: string, listener: EventListenerOrEventListenerObject) => {
        active += 1;
        listeners.add(listener as () => void);
      },
      removeEventListener: (_event: string, listener: EventListenerOrEventListenerObject) => {
        active -= 1;
        listeners.delete(listener as () => void);
      },
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;

    try {
      await seedSettings({ language: 'en', theme: 'system' });
      const { unmount } = renderShell();
      for (let i = 0; i < 20; i += 1) {
        await act(async () => {
          await useSettingsStore
            .getState()
            .updateSettings({ theme: i % 2 === 0 ? 'dark' : 'system' });
        });
      }
      expect(active).toBeLessThanOrEqual(1);
      unmount();
      expect(active).toBe(0);
    } finally {
      window.matchMedia = original;
    }
  });

  it('blocks with a friendly capability message when WebGL2 is missing', async () => {
    await seedSettings({ language: 'en' });
    renderShell({ capabilities: { ...CAPABLE, webgl2: false } });
    expect(screen.getByRole('alert')).toHaveTextContent("Graphics aren't ready on this device");
    expect(screen.queryByTestId('home')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('shell components', () => {
  it('shows a tooltip on focus and hides it on blur', async () => {
    render(
      <Tooltip content="Helpful sentence">
        <button type="button">Hover me</button>
      </Tooltip>,
    );
    fireEvent.focus(screen.getByRole('button', { name: 'Hover me' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent('Helpful sentence');
    fireEvent.blur(screen.getByRole('button', { name: 'Hover me' }));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('supports keyboard navigation in SegmentedControl', async () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        label="Theme"
        value="light"
        onChange={onChange}
        options={[
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
      />,
    );
    const group = screen.getByRole('radiogroup', { name: 'Theme' });
    fireEvent.keyDown(group, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenCalledWith('dark');
    expect(screen.getByRole('radio', { name: 'Light' })).toHaveAttribute('aria-checked', 'true');
  });

  it('reports slider changes', () => {
    const onChange = vi.fn();
    render(
      <Slider
        label="Size"
        min={0}
        max={5}
        step={1}
        value={1}
        valueText="90%"
        description="Scales the interface."
        onChange={onChange}
      />,
    );
    const slider = screen.getByRole('slider', { name: 'Size' });
    fireEvent.change(slider, { target: { value: '4' } });
    expect(onChange).toHaveBeenCalledWith(4);
  });

  it('traps focus, closes on Escape, and returns focus to the trigger', async () => {
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open dialog
          </button>
          <Dialog
            open={open}
            title="Test dialog"
            onClose={() => setOpen(false)}
            closeLabel="Close"
            closeTooltip="Close"
          >
            <button type="button">Inside A</button>
            <button type="button">Inside B</button>
          </Dialog>
        </div>
      );
    }
    const user = userEvent.setup();
    render(<Host />);
    const trigger = screen.getByRole('button', { name: 'Open dialog' });
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Test dialog' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('keeps at most three toasts and dismisses them after four seconds', async () => {
    vi.useFakeTimers();
    try {
      for (let i = 0; i < 4; i += 1) {
        useToastStore.getState().pushToast('toast.writeFailed');
      }
      expect(useToastStore.getState().toasts).toHaveLength(3);
      render(<ToastViewport />);
      expect(screen.getAllByRole('status')).toHaveLength(3);
      act(() => {
        vi.advanceTimersByTime(4_000);
      });
      expect(screen.queryAllByRole('status')).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('pauses toast auto-dismiss while hovered', () => {
    vi.useFakeTimers();
    try {
      useToastStore.getState().pushToast('toast.writeFailed');
      render(<ToastViewport />);
      const toast = screen.getByRole('status');
      fireEvent.mouseEnter(toast);
      act(() => {
        vi.advanceTimersByTime(8_000);
      });
      expect(screen.getByRole('status')).toBeInTheDocument();
      fireEvent.mouseLeave(toast);
      act(() => {
        vi.advanceTimersByTime(4_000);
      });
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('catches render errors and copies diagnostics', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const writeText = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    function Boom(): never {
      throw new Error('boom-test');
    }
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    fireEvent.click(screen.getByRole('button', { name: 'Copy diagnostics' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(String(writeText.mock.calls[0]?.[0])).toContain('boom-test');
    expect(await screen.findByText('Diagnostics copied')).toBeInTheDocument();
    consoleSpy.mockRestore();
  });

  it('runs a toast action and dismisses the toast', () => {
    const onAction = vi.fn();
    useToastStore.getState().pushToast('render.qualityAdjusted', undefined, {
      labelKey: 'render.undo',
      onAction,
    });
    render(<ToastViewport />);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it('renders Button labels', () => {
    const onClick = vi.fn();
    render(
      <Button variant="primary" onClick={onClick}>
        Save
      </Button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
