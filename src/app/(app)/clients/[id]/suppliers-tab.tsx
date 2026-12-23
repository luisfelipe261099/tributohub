import { Info, Truck } from 'lucide-react';
import { formatBRL, formatCnpj } from '@/lib/format';
import type { SupplierRow } from '@/lib/fiscal/simulate';

const REGIME = {
  simples: { label: 'Simples', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  mei: { label: 'MEI', cls: 'bg-red-50 text-red-700 border-red-200' },
  normal: { label: 'Regime normal', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  desconhecido: { label: 'Não informado', cls: 'bg-slate-50 text-slate-500 border-slate-200' },
} as const;

export function SuppliersTab({
  rows,
  totals,
  isSimplesClient,
  annualized,
}: {
  rows: SupplierRow[];
  totals: { purchases: number; lost: number; simplesPurchases: number };
  isSimplesClient: boolean;
  annualized: boolean;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-xs">
        <Truck className="mx-auto h-8 w-8 text-slate-300" />
        <p className="mt-3 text-sm font-medium text-slate-800">Nenhuma nota de compra enviada ainda</p>
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
          Envie também os XMLs de <strong>entrada</strong> (notas que os fornecedores emitiram para este cliente). Vamos mostrar quanto crédito de IBS/CBS ele perde comprando de quem é do Simples ou MEI.
        </p>
      </div>
    );
  }

  const share = totals.purchases > 0 ? (totals.simplesPurchases / totals.purchases) * 100 : 0;
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs text-slate-500">Compras {annualized ? 'por ano (estimado)' : 'no período'}</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{formatBRL(totals.purchases)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs text-slate-500">Comprado de Simples/MEI</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{share.toFixed(0)}%</p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 shadow-xs">
          <p className="text-xs text-red-700">Crédito de IBS/CBS que deixa de aproveitar</p>
          <p className="mt-1 text-xl font-bold text-red-700">{formatBRL(totals.lost)}{annualized ? '/ano' : ''}</p>
        </div>
      </div>

      {isSimplesClient && (
        <p className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <Info className="h-4 w-4 shrink-0" /> Este cliente é do Simples: ele não aproveita crédito da mesma forma. A análise é mais útil para clientes do Lucro Presumido ou Real.
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Fornecedor</th>
              <th className="px-4 py-3 font-medium">Regime</th>
              <th className="px-4 py-3 text-right font-medium">Compras</th>
              <th className="px-4 py-3 text-right font-medium">Crédito possível</th>
              <th className="px-4 py-3 text-right font-medium">Crédito perdido</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.cnpj}>
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-900">{r.name ?? 'Fornecedor'}</p>
                  <p className="font-mono text-xs text-slate-500">{formatCnpj(r.cnpj)}</p>
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${REGIME[r.regime].cls}`}>{REGIME[r.regime].label}</span>
                </td>
                <td className="px-4 py-3 text-right text-slate-800">{formatBRL(r.purchases)}</td>
                <td className="px-4 py-3 text-right text-slate-500">{formatBRL(r.creditFull)}</td>
                <td className={`px-4 py-3 text-right font-semibold ${r.lostCredit > 0 ? 'text-red-600' : 'text-slate-400'}`}>{formatBRL(r.lostCredit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs leading-relaxed text-slate-500">
        Com IBS/CBS, quem compra de empresa do regime normal recupera o imposto como crédito. Comprando de Simples, o crédito se limita ao que está embutido no DAS; de MEI, praticamente não há crédito. Use isso para negociar preço ou trocar de fornecedor. Valores de um ano nas regras de 2027 e 2028: fornecedor do regime normal gera cerca de 10,5% de crédito; do Simples, cerca de 1,3% (comércio com R$ 1 milhão de receita por ano). A diferença muda a partir de 2029, com o IBS.
      </p>
    </div>
  );
}
