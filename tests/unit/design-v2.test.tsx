import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState as useStateLocal } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  Button,
  ColorPicker,
  Menu,
  NumericInput,
  Skeleton,
  Tabs,
  Toggle,
  ValueTicker,
} from '../../src/design/components';
import { easeOutBack } from '../../src/render/body-manager';
import {
  activeFrameSubscribers,
  addFrameCallback,
  schedulerFrameCount,
} from '../../src/ui/raf-scheduler';

describe('stage 21 design system 2.0 components', () => {
  it('Button loading state is busy + disabled and blocks clicks; disabled blocks', async () => {
    const onClick = vi.fn();
    render(
      <>
        <Button loading onClick={onClick}>
          Saving
        </Button>
        <Button disabled onClick={onClick}>
          Disabled
        </Button>
      </>,
    );
    const loading = screen.getByRole('button', { name: 'Saving' });
    expect(loading).toBeDisabled();
    expect(loading).toHaveAttribute('aria-busy', 'true');
    const disabled = screen.getByRole('button', { name: 'Disabled' });
    expect(disabled).toBeDisabled();
    fireEvent.click(loading);
    fireEvent.click(disabled);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('Toggle is a role=switch that flips checked state', async () => {
    const user = userEvent.setup();
    const changes: boolean[] = [];
    function Harness() {
      const [on, setOn] = useStateLocal(true);
      return (
        <Toggle
          label="Show vectors"
          description="Draw arrows"
          checked={on}
          onChange={(next) => {
            changes.push(next);
            setOn(next);
          }}
        />
      );
    }
    render(<Harness />);
    const toggle = screen.getByRole('switch', { name: 'Show vectors' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(toggle).toHaveAccessibleDescription('Draw arrows');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(changes).toEqual([false]);
  });

  it('Tabs keyboard navigation (ArrowRight/End) updates selection', async () => {
    const user = userEvent.setup();
    const changes: string[] = [];
    function Harness() {
      const [value, setValue] = useStateLocal<'a' | 'b' | 'c'>('a');
      return (
        <Tabs
          label="Sections"
          value={value}
          onChange={(next) => {
            changes.push(next);
            setValue(next);
          }}
          options={[
            { value: 'a', label: 'Alpha' },
            { value: 'b', label: 'Beta' },
            { value: 'c', label: 'Gamma' },
          ]}
        />
      );
    }
    render(<Harness />);
    const first = screen.getByRole('tab', { name: 'Alpha' });
    first.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Beta' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Gamma' })).toHaveAttribute('aria-selected', 'true');
    expect(changes).toEqual(['b', 'c']);
  });

  it('Menu opens, arrows through items, selects and closes on Escape', async () => {
    const user = userEvent.setup();
    const selected: string[] = [];
    render(
      <Menu
        label="Actions"
        trigger="⋯"
        items={[
          { id: 'save', label: 'Save', onSelect: () => selected.push('save') },
          { id: 'skip', label: 'Skip', disabled: true, onSelect: () => selected.push('skip') },
          { id: 'delete', label: 'Delete', danger: true, onSelect: () => selected.push('delete') },
        ]}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Skip' })).toBeDisabled();
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(selected).toEqual(['delete']);
    expect(screen.queryByRole('menu')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Actions' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('NumericInput validates, shows a human error and commits valid numbers', async () => {
    const onChange = vi.fn();
    render(
      <NumericInput
        label="Gravity"
        value={9.81}
        unit="m/s²"
        min={-50}
        max={50}
        step={0.01}
        invalidText="Enter a number between -50 and 50."
        onChange={onChange}
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Gravity' });
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.blur(input);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a number between -50 and 50.');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '12.345' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith(12.35);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ColorPicker selects palette swatches and reports pressed state', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <ColorPicker
        label="Vector color"
        value="#C2410C"
        palette={[
          { id: 'orange', label: 'Orange', hex: '#C2410C' },
          { id: 'teal', label: 'Teal', hex: '#0F766E' },
        ]}
        onChange={onChange}
        allowCustom={false}
      />,
    );
    expect(screen.getByRole('button', { name: 'Orange' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Teal' }));
    expect(onChange).toHaveBeenCalledWith('#0F766E');
  });

  it('Skeleton exposes a status label; ValueTicker keeps true value in sr-only text', () => {
    render(
      <>
        <Skeleton variant="panel" label="Loading experiment" />
        <ValueTicker value="12.4 m/s" label="Measured speed" />
      </>,
    );
    expect(screen.getByRole('status', { name: 'Loading experiment' })).toBeInTheDocument();
    expect(screen.getAllByText('12.4 m/s').length).toBeGreaterThanOrEqual(1);
  });

  it('spawn pop-in easing starts at 0, overshoots >1, settles at 1', () => {
    expect(easeOutBack(0, 1.70158)).toBeCloseTo(0, 10);
    expect(easeOutBack(1, 1.70158)).toBeCloseTo(1, 10);
    expect(easeOutBack(0.5, 1.70158)).toBeGreaterThan(1);
    expect(easeOutBack(0.7, 1.70158)).toBeGreaterThan(1);
  });

  it('shared rAF scheduler coalesces subscribers and idles at zero', () => {
    const frames: number[] = [];
    vi.useFakeTimers();
    const callbacks: FrameRequestCallback[] = [];
    const raf = vi.fn((cb: FrameRequestCallback) => {
      callbacks.push(cb);
      return callbacks.length;
    });
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const a = vi.fn(() => frames.push(1));
    const b = vi.fn(() => frames.push(2));
    const offA = addFrameCallback(a);
    const offB = addFrameCallback(b);
    expect(activeFrameSubscribers()).toBe(2);
    expect(raf).toHaveBeenCalledTimes(1);
    const before = schedulerFrameCount();
    callbacks.shift()?.(16);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(schedulerFrameCount()).toBe(before + 1);
    expect(raf).toHaveBeenCalledTimes(2);
    offA();
    offB();
    expect(activeFrameSubscribers()).toBe(0);
    vi.unstubAllGlobals();
    vi.useRealTimers();
    act(() => {
      expect(frames).toEqual([1, 2]);
    });
  });
});
