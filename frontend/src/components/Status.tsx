import type { EventStatus } from '@/lib/types';

export function StatusBadge({ status }: { status: EventStatus }) {
  return <span className={`badge ${status}`}>{status}</span>;
}

export function Notice({
  kind = 'info',
  children,
}: {
  kind?: 'info' | 'error' | 'success';
  children: React.ReactNode;
}) {
  return (
    <div className={`notice ${kind === 'info' ? '' : kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}
