import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { cn } from '@/lib/cn';

export const SEMAPHORE = {
  vermelho: { label: 'Crítico', bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200', dot: 'bg-red-500', bar: 'bg-red-500' },
  amarelo: { label: 'Atenção', bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', dot: 'bg-amber-500', bar: 'bg-amber-500' },
  verde: { label: 'Pronto', bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', dot: 'bg-emerald-500', bar: 'bg-emerald-500' },
  sem_dados: { label: 'Sem dados', bg: 'bg-slate-50', text: 'text-slate-500', border: 'border-slate-200', dot: 'bg-slate-400', bar: 'bg-slate-300' },
} as const;

export type SemaphoreKey = keyof typeof SEMAPHORE;

export function SemaphoreBadge({ status, className }: { status: SemaphoreKey; className?: string }) {
  const s = SEMAPHORE[status];
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap', s.bg, s.text, s.border, className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', s.dot)} />
      {s.label}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: 'ok' | 'atencao' | 'critico' }) {
  if (severity === 'critico')
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
        <XCircle className="h-3 w-3" /> Crítico
      </span>
    );
  if (severity === 'atencao')
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
        <AlertTriangle className="h-3 w-3" /> Atenção
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
      <CheckCircle2 className="h-3 w-3" /> OK
    </span>
  );
}

export function ScoreBar({ score, status }: { score: number | null; status: SemaphoreKey }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="w-7 text-xs font-bold text-slate-900">{score ?? '—'}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className={cn('h-full rounded-full', SEMAPHORE[status].bar)} style={{ width: `${score ?? 0}%` }} />
      </div>
    </div>
  );
}
