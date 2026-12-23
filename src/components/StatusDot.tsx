import type { CompanyStatus } from '../types/company';

const STATUS_META: Record<CompanyStatus, { dot: string; text: string }> = {
  Active: { dot: '#059669', text: '#047857' },
  Amalgamated: { dot: '#1d4ed8', text: '#1e40af' },
  'Under Liquidation': { dot: '#d97706', text: '#92400e' },
  'Strike Off': { dot: '#e11d48', text: '#be123c' },
};

export function StatusDot({
  status,
  quiet = false,
  className = '',
}: {
  status: CompanyStatus;
  quiet?: boolean;
  className?: string;
}) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap ${
        quiet ? 'text-secondary font-normal' : 'font-medium'
      } ${className}`}
      style={quiet ? undefined : { color: meta.text }}
    >
      <span
        className="size-[7px] shrink-0 rounded-full"
        style={{ backgroundColor: meta.dot }}
        aria-hidden="true"
      />
      <span>{status}</span>
    </span>
  );
}
