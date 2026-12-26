import { IconClose } from '../design/components';

export type LabPanelSide = 'start' | 'end' | 'startBottom' | 'endBottom';

interface LabPanelTabProps {
  readonly label: string;
  readonly side: LabPanelSide;
  readonly testId: string;
  readonly onOpen: () => void;
}

/** Collapsed edge tab for a floating lab panel (stage 22 progressive disclosure). */
export function LabPanelTab({ label, side, testId, onOpen }: LabPanelTabProps) {
  return (
    <button
      type="button"
      className={`lab-panel-tab lab-panel-tab--${side} glass`}
      aria-expanded={false}
      data-testid={testId}
      onClick={onOpen}
    >
      <span>{label}</span>
    </button>
  );
}

interface LabPanelCollapseProps {
  readonly label: string;
  readonly testId: string;
  readonly onClose: () => void;
}

export function LabPanelCollapse({ label, testId, onClose }: LabPanelCollapseProps) {
  return (
    <button
      type="button"
      className="lab-panel-collapse icon-btn glass"
      aria-label={label}
      title={label}
      data-testid={testId}
      onClick={onClose}
    >
      <IconClose size={16} />
    </button>
  );
}
