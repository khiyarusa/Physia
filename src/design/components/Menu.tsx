import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from './cx';

export interface MenuItem {
  readonly id: string;
  readonly label: string;
  readonly icon?: ReactNode;
  readonly disabled?: boolean;
  readonly danger?: boolean;
  readonly onSelect: () => void;
}

interface MenuProps {
  readonly label: string;
  readonly trigger: ReactNode;
  readonly items: readonly MenuItem[];
  readonly className?: string;
  readonly initialOpen?: boolean;
}

/** Accessible popover menu with roving focus, Escape and outside-click close. */
export function Menu({ label, trigger, items, className, initialOpen = false }: MenuProps) {
  const [open, setOpen] = useState(initialOpen);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        rootRef.current &&
        event.target instanceof Node &&
        !rootRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const firstEnabled = items.findIndex((item) => !item.disabled);
    setActiveIndex(firstEnabled < 0 ? 0 : firstEnabled);
  }, [open, items]);

  const focusItem = (index: number) => {
    const menu = rootRef.current?.querySelector<HTMLElement>('[role="menu"]');
    const buttons = menu
      ? Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'))
      : [];
    const total = buttons.length;
    if (total === 0) return;
    const next = ((index % total) + total) % total;
    setActiveIndex(next);
    buttons[next]?.focus();
  };

  const closeAndReturnFocus = () => {
    setOpen(false);
    rootRef.current?.querySelector<HTMLElement>('.menu__trigger')?.focus();
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeAndReturnFocus();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusItem(activeIndex + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusItem(activeIndex - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusItem(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusItem(-1);
    }
  };

  return (
    <div
      ref={rootRef}
      className={cx('menu', className)}
      onKeyDown={open ? onMenuKeyDown : undefined}
    >
      <button
        type="button"
        className="menu__trigger"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          } else if (event.key === 'Escape' && open) {
            event.preventDefault();
            closeAndReturnFocus();
          }
        }}
      >
        {trigger}
      </button>
      {open ? (
        <div
          id={menuId}
          className="menu__popup glass"
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKeyDown}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              className={cx('menu__item', item.danger && 'menu__item--danger')}
              onClick={() => {
                item.onSelect();
                closeAndReturnFocus();
              }}
            >
              {item.icon ? (
                <span className="menu__icon" aria-hidden="true">
                  {item.icon}
                </span>
              ) : null}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
