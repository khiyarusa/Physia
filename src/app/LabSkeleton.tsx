import { Skeleton } from '../design/components';

interface LabSkeletonProps {
  readonly label: string;
}

/** Designed lab loading state: canvas placeholder + floating glass skeleton panels. */
export function LabSkeleton({ label }: LabSkeletonProps) {
  return (
    <div className="lab-skeleton" role="status" aria-label={label} data-testid="lab-skeleton">
      <div className="lab-skeleton__badge glass">
        <Skeleton variant="text" lines={1} />
      </div>
      <div className="lab-skeleton__panel lab-skeleton__panel--start glass">
        <Skeleton variant="panel" />
      </div>
      <div className="lab-skeleton__panel lab-skeleton__panel--end glass">
        <Skeleton variant="panel" />
      </div>
      <div className="lab-skeleton__dock glass">
        <Skeleton variant="circle" />
        <Skeleton variant="circle" />
        <Skeleton variant="circle" />
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
