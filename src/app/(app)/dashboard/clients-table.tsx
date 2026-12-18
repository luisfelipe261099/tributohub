'use client';
import { ChevronRight, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { ScoreBar, SemaphoreBadge } from '@/components/ui/badges';
import { formatCnpj, REGIME_LABEL } from '@/lib/format';
import type { ClientRow } from '@/lib/session';

export function ClientsTable({ clients, threshold, meId }: { clients: ClientRow[]; threshold: number; meId?: string }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [mine, setMine] = useState(false);
  const anyAssigned = clients.some((c) => c.assigned_to);
  const filtered = useMemo(() => {
    const s = q.toLowerCase().trim();
    const d = s.replace(/\D/g, '');
    return clients.filter(
      (c) => (!mine || c.assigned_to === meId) && (!s || c.company_name.toLowerCase().includes(s) || (d && c.cnpj.includes(d)) || REGIME_LABEL[c.tax_regime].toLowerCase().includes(s)),
    );
  }, [clients, q, mine, meId]);

  return (
    <div data-tour="clients" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:px-6">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Diagnóstico por Empresa</h2>
          <p className="text-xs text-slate-500">Ordenado automaticamente por urgência (Vermelho no topo)</p>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
        {anyAssigned && (
          <button
            onClick={() => setMine((v) => !v)}
            className={`shrink-0 cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition ${mine ? 'border-[var(--brand)] bg-[var(--brand)] text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
          >
            Meus clientes
          </button>
        )}
        <div className="relative w-full sm:w-64">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar empresa ou CNPJ..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-9 text-sm focus:ring-2 focus:ring-slate-300 focus:outline-none"
          />
        </div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              <th className="px-6 py-3">Empresa / CNPJ</th>
              <th className="px-4 py-3">Regime</th>
              <th className="px-4 py-3">Score 2027</th>
              <th className="px-4 py-3">Semáforo</th>
              <th className="px-4 py-3">% Vendas B2B</th>
              <th className="px-6 py-3 text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {filtered.map((c, idx) => {
              const hybrid = c.tax_regime === 'simples_nacional' && (c.b2b_revenue_percent ?? 0) > threshold;
              return (
                <tr key={c.id} onClick={() => router.push(`/clients/${c.id}`)} className="group cursor-pointer transition hover:bg-slate-50/80">
                  <td className="px-6 py-3.5">
                    <p className="font-semibold text-slate-900">{c.company_name}</p>
                    <p className="mt-0.5 font-mono text-xs text-slate-500">{formatCnpj(c.cnpj)}</p>
                  </td>
                  <td className="px-4 py-3.5 text-xs font-medium whitespace-nowrap text-slate-600">{REGIME_LABEL[c.tax_regime]}</td>
                  <td className="min-w-[140px] px-4 py-3.5">
                    <ScoreBar score={c.health_score} status={c.semaphore_status} />
                  </td>
                  <td className="px-4 py-3.5">
                    <SemaphoreBadge status={c.semaphore_status} />
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-800">
                        {c.b2b_revenue_percent === null ? '—' : `${Math.round(Number(c.b2b_revenue_percent))}%`}
                      </span>
                      {hybrid && (
                        <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Oportunidade Híbrido</span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-3.5 text-right whitespace-nowrap">
                    <Link
                      href={`/clients/${c.id}`}
                      data-tour={idx === 0 ? 'open-diagnostic' : undefined}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                    >
                      Abrir Diagnóstico <ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="px-6 py-10 text-center text-sm text-slate-500">
                  Nenhuma empresa encontrada para “{q}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
