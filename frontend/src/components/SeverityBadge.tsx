import type { Severity } from '../types/alert';

interface SeverityConfig {
  bg: string;
  text: string;
  border: string;
}

const severityColors: Record<Severity, SeverityConfig> = {
  5: { bg: 'bg-rose-500/15', text: 'text-rose-600 dark:text-rose-300', border: 'border-rose-500/30' },
  4: { bg: 'bg-orange-500/15', text: 'text-orange-600 dark:text-orange-300', border: 'border-orange-500/30' },
  3: { bg: 'bg-yellow-500/15', text: 'text-yellow-600 dark:text-yellow-300', border: 'border-yellow-500/30' },
  2: { bg: 'bg-amber-500/15', text: 'text-amber-600 dark:text-amber-300', border: 'border-amber-500/30' },
  1: { bg: 'bg-sky-500/15', text: 'text-sky-600 dark:text-sky-300', border: 'border-sky-500/30' },
  0: { bg: 'bg-slate-500/15', text: 'text-slate-400 dark:text-slate-500', border: 'border-slate-500/30' },
};

function SeverityBadge({ severity, label }: { severity: Severity; label: string }) {
  const colors = severityColors[severity];
  return (
    <span
      className={`${colors.bg} ${colors.text} ${colors.border} text-[10px] px-2 py-1 rounded font-medium border inline-block`}
    >
      {label}
    </span>
  );
}

export default SeverityBadge;
