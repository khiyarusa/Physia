import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { TOOLTIP_LONG_PRESS_MS } from '../../config/app';

interface TooltipProps {
  readonly content: string;
  readonly children: ReactNode;
  readonly side?: 'top' | 'bottom';
}

export function Tooltip({ content, children, side = 'bottom' }: TooltipProps) {
  const [visible, setVisible] = useState(false);
  const tooltipId = useId();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const show = () => setVisible(true);
  const hide = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setVisible(false);
  };

  return (
    <span
      className="tooltip-anchor"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onTouchStart={() => {
        timerRef.current = setTimeout(show, TOOLTIP_LONG_PRESS_MS);
      }}
      onTouchEnd={hide}
      onTouchCancel={hide}
    >
      {children}
      {visible ? (
        <span className={`tooltip tooltip--${side}`} role="tooltip" id={tooltipId}>
          {content}
        </span>
      ) : null}
    </span>
  );
}
