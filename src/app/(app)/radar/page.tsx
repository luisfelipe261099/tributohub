import { ChevronRight, FileText, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import { formatBRL, formatCnpj, REGIME_LABEL } from '@/lib/format';
import { getClients, getContext } from '@/lib/session';

export default async function RadarPage() {
  const { office } = await getContext();
  const threshold = Number(office.b2b_threshold_percent);
  const clients = (await getClients())
    .filter((c) => c.tax_regime === 'simples_nacional' && c.b2b_revenue_percent !== null)
    .sort((a, b) => Number(b.b2b_revenue_percent) - Number(a.b2b_revenue_percent));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Radar Comercial B2B</h1>
        <p className="mt-1 text-sm text-slate-500">
          Clientes do Simples Nacional que vendem muito para outras empresas. Para esses compradores, o crédito de IBS/CBS vindo do Simples é menor do que o de um fornecedor do regime regular — é aqui que entra a conversa sobre o recolhimento de IBS/CBS “por fora” (Simples Híbrido). Limite configurado: {threshold}% (altere em White-Label).
        </p>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              <th className="px-6 py-3">Empresa</th>
              <th className="px-4 py-3">Faturamento auditado</th>
              <th className="px-4 py-3">% Vendas B2B</th>
              <th className="px-6 py-3 text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {clients.map((c) => {
              const pct = Number(c.b2b_revenue_percent);
              return (
                <tr key={c.id}>
                  <td className="px-6 py-3.5">
                    <p className="font-semibold text-slate-900">{c.company_name}</p>
                    <p className="font-mono text-xs text-slate-500">
                      {formatCnpj(c.cnpj)} · {REGIME_LABEL[c.tax_regime]}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-xs font-semibold text-slate-800">{formatBRL(c.total_revenue)}</td>
                  <td className="min-w-[200px] px-4 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="w-10 text-xs font-bold">{Math.round(pct)}%</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full rounded-full ${pct > threshold ? 'bg-amber-500' : 'bg-slate-300'}`} style={{ width: `${pct}%` }} />
                      </div>
                      {pct > threshold && <TrendingUp className="h-4 w-4 text-amber-500" />}
                    </div>
                  </td>
                  <td className="px-6 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex gap-2">
                      <Link href={`/report/${c.id}`} target="_blank" className={buttonClass('outline', 'sm')}>
                        <FileText className="h-3.5 w-3.5" /> PDF
                      </Link>
                      <Link href={`/clients/${c.id}?tab=radar`} className={buttonClass('outline', 'sm')}>
                        Abrir <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
            {clients.length === 0 && (
              <tr>
                <td colSpan={4} className="px-6 py-10 text-center text-slate-500">
                  Nenhum cliente do Simples Nacional auditado ainda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
