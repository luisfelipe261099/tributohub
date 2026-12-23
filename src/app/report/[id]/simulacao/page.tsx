import { notFound } from 'next/navigation';
import { monthLabel, ReportFrame } from '@/components/report/report-frame';
import { formatBRL, formatCnpj, REGIME_LABEL } from '@/lib/format';
import { ANEXOS, proximaJanela } from '@/lib/fiscal/simples';
import { simulate } from '@/lib/fiscal/simulate';
import { appName, getContext, type ClientRow } from '@/lib/session';
import { loadSimulation } from '@/lib/sim-data';

export const metadata = { title: 'Simulação de impacto — Reforma Tributária' };
const p100 = (v: number) => `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;

export default async function SimulationReport({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { supabase, office } = await getContext();
  const { data: client } = await supabase.from('clients').select('*').eq('id', id).maybeSingle<ClientRow>();
  if (!client) notFound();
  const sim = await loadSimulation(supabase, client);
  const p = sim.premises;
  const r = simulate(client.tax_regime, p);
  const isSimples = !!r.simples;
  const rows = isSimples ? r.simples!.outside.rows : r.rows;
  const focus = r.focus;
  const max = Math.max(1, ...rows.map((x) => x.total), ...(isSimples ? r.simples!.inside.rows.map((x) => x.total) : []));

  return (
    <ReportFrame
      office={office}
      subtitle="Simulação de impacto · IBS e CBS 2027–2033"
      period={monthLabel()}
      footer={`Estimativa preparada por ${office.name} com base nas notas fiscais analisadas e nas premissas listadas. A alíquota do IBS ainda não é definitiva e a da CBS é revista todo ano; os valores reais dependem da legislação vigente e das operações da empresa. Tecnologia por ${appName()}.`}
    >
      <section>
        <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">Empresa</p>
        <h1 className="mt-0.5 text-xl font-bold text-slate-900">{client.company_name}</h1>
        <p className="text-sm text-slate-500">CNPJ {formatCnpj(client.cnpj)} · {REGIME_LABEL[client.tax_regime]}</p>
      </section>

      <section className="rounded-xl border p-5" style={{ borderColor: office.primary_color, background: `${office.primary_color}0d` }}>
        <p className="text-xs font-bold tracking-wide uppercase" style={{ color: office.primary_color }}>Conclusão</p>
        <p className="mt-1.5 text-base font-semibold text-slate-900">{r.headline}</p>
      </section>

      <section className="grid grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs text-slate-500">{isSimples ? 'DAS hoje (ano)' : 'Tributos sobre consumo hoje'}</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{formatBRL(r.baseline)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs text-slate-500">{isSimples ? 'DAS + IBS/CBS por fora (ano)' : 'Estimativa 2033'}</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{formatBRL(focus.total)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs text-slate-500">Diferença por ano</p>
          <p className={`mt-1 text-lg font-bold ${focus.delta > 0 ? 'text-red-600' : 'text-emerald-600'}`}>{focus.delta > 0 ? '+' : ''}{formatBRL(focus.delta)}</p>
        </div>
      </section>

      {isSimples && (
        <section className="grid grid-cols-2 gap-4 text-sm">
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500">Crédito para clientes PJ — ficando no Simples</p>
            <p className="mt-1 font-bold text-slate-900">{formatBRL(r.simples!.inside.creditNow)} por ano</p>
          </div>
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500">Crédito para clientes PJ — IBS/CBS por fora</p>
            <p className="mt-1 font-bold text-slate-900">{formatBRL(r.simples!.outside.creditNow)} por ano</p>
          </div>
          <p className="col-span-2 text-[11px] leading-relaxed text-slate-600">
            Valores de um ano nas regras de 2027 e 2028. A escolha vale por semestre; próxima janela: {proximaJanela().texto}. O custo extra considera que o preço de venda não muda.
          </p>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-sm font-bold text-slate-900">Ano a ano</h2>
        <div className="flex h-32 items-end gap-3">
          {rows.map((x, i) => (
            <div key={x.year} className="flex h-full flex-1 flex-col justify-end">
              <div className="flex h-full items-end justify-center gap-0.5">
                {isSimples && <div className="w-full max-w-6 rounded-t bg-slate-300" style={{ height: `${(r.simples!.inside.rows[i]!.total / max) * 100}%` }} />}
                <div className="w-full max-w-6 rounded-t" style={{ height: `${(x.total / max) * 100}%`, background: office.primary_color }} />
              </div>
              <span className="mt-1 text-center text-[10px] text-slate-500">{x.year}</span>
            </div>
          ))}
        </div>
        {isSimples && <p className="mt-2 text-[10px] text-slate-500">Cinza: ficar no Simples · Cor: IBS/CBS por fora</p>}
        <table className="mt-4 w-full text-right text-[11px]">
          <thead className="text-slate-500">
            <tr className="border-b border-slate-200">
              <th className="py-1.5 text-left font-medium">Ano</th>
              <th className="py-1.5 font-medium">{isSimples ? 'DAS' : 'PIS/Cofins + ICMS/ISS'}</th>
              <th className="py-1.5 font-medium">CBS</th>
              <th className="py-1.5 font-medium">IBS</th>
              <th className="py-1.5 font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.year} className="border-b border-slate-100">
                <td className="py-1.5 text-left font-medium">{x.year}</td>
                <td className="py-1.5">{formatBRL(x.oldTaxes)}</td>
                <td className="py-1.5">{formatBRL(x.cbs)}</td>
                <td className="py-1.5">{formatBRL(x.ibs)}</td>
                <td className="py-1.5 font-semibold">{formatBRL(x.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="rounded-xl bg-slate-50 p-4 text-[11px] leading-relaxed text-slate-600">
        <p className="mb-1 font-semibold text-slate-800">Premissas</p>
        Faturamento anual {formatBRL(p.annualRevenue)} · vendas para empresas {p100(p.b2bShare)} · compras com crédito {p100(p.purchasesShare)} do faturamento ·{' '}
        {isSimples ? `DAS efetivo ${p100(r.simples!.das.efetiva)} (Anexo ${p.anexo}, ${ANEXOS[p.anexo].nome.toLowerCase()}, ${p.dasManual === null ? `${r.simples!.das.faixa}ª faixa` : 'informado pelo escritório'})` : `PIS/Cofins ${p100(p.pisCofinsRate)} e ICMS/ISS ${p100(p.icmsIssRate)} do faturamento`} · mix: integral {p100(p.mix.integral)}, redução 60% {p100(p.mix.reducao_60)}, redução 30% {p100(p.mix.reducao_30)}, zero {p100(p.mix.zero)} · CBS {p100(p.cbsRate)} (referência 2027, Resolução do Senado nº 61/2026) · IBS cheio {p100(p.ibsRate)} (estimativa CGIBS). Transição: a cobrança de CBS e IBS começa em 1º/3/2027; ICMS/ISS caem 10% ao ano de 2029 a 2032 e acabam em 2033.
      </section>
    </ReportFrame>
  );
}
