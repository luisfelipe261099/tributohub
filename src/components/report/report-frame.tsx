import { OfficeMark } from '@/components/office-mark';
import { PrintButton } from '@/app/report/[id]/print-button';
import type { Office } from '@/lib/session';

/** Moldura A4 com a marca do escritório (white-label) para os relatórios em PDF. */
export function ReportFrame({ office, subtitle, period, footer, children }: { office: Office; subtitle: string; period: string; footer: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-100 py-8 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] justify-end gap-2 px-4">
        <PrintButton color={office.primary_color} />
      </div>
      <article
        className="mx-auto max-w-[210mm] space-y-6 bg-white p-10 shadow-lg print:max-w-none print:p-0 print:shadow-none"
        style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}
      >
        <header className="flex items-center justify-between border-b-2 pb-5" style={{ borderColor: office.primary_color }}>
          <div className="flex items-center gap-3">
            <OfficeMark name={office.name} logoUrl={office.logo_url} color={office.primary_color} size={44} />
            <div>
              <p className="text-base font-bold text-slate-900">{office.name}</p>
              <p className="text-xs text-slate-500">{subtitle}</p>
            </div>
          </div>
          <span className="text-xs text-slate-400">{period}</span>
        </header>
        {children}
        <footer className="border-t border-slate-200 pt-4 text-[10px] leading-relaxed text-slate-400">{footer}</footer>
      </article>
    </div>
  );
}

export function monthLabel(d = new Date()) {
  const raw = d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/** Linha simples de evolução do score (SVG puro, imprime bem). */
export function ScoreLine({ points, color }: { points: { label: string; score: number | null }[]; color: string }) {
  const pts = points.filter((p) => p.score !== null) as { label: string; score: number }[];
  if (pts.length === 0) return <p className="text-xs text-slate-400">Sem histórico ainda.</p>;
  const W = 520, H = 140, pad = 24;
  const x = (i: number) => (pts.length === 1 ? W / 2 : pad + (i * (W - 2 * pad)) / (pts.length - 1));
  const y = (s: number) => H - pad - (s / 100) * (H - 2 * pad);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Evolução do índice de prontidão">
      {[0, 50, 70, 85, 100].map((g) => (
        <g key={g}>
          <line x1={pad} x2={W - pad} y1={y(g)} y2={y(g)} stroke="#e2e8f0" strokeDasharray={g === 70 || g === 85 ? '4 3' : undefined} />
          <text x={4} y={y(g) + 3} fontSize="9" fill="#94a3b8">{g}</text>
        </g>
      ))}
      <path d={d} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {pts.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.score)} r={3.5} fill="#fff" stroke={color} strokeWidth={2} />
          <text x={x(i)} y={y(p.score) - 8} fontSize="10" textAnchor="middle" fill="#0f172a" fontWeight="600">{p.score}</text>
          <text x={x(i)} y={H - 6} fontSize="9" textAnchor="middle" fill="#64748b">{p.label}</text>
        </g>
      ))}
    </svg>
  );
}
