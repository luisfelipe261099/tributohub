'use client';
import { Calculator, FileText, Info, RotateCcw, Save } from 'lucide-react';
import { useMemo, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { formatBRL } from '@/lib/format';
import { ANEXO_KEYS, ANEXOS, proximaJanela, type Anexo } from '@/lib/fiscal/simples';
import { dasOf, mergePremises, simulate, type SimPremises, type YearRow } from '@/lib/fiscal/simulate';
import type { TaxRegime } from '@/lib/fiscal/types';
import { saveSimSettings } from '../actions';

export interface SimProps {
  clientId: string;
  regime: TaxRegime;
  premises: SimPremises;
  derived: Partial<SimPremises>;
  periodLabel: string;
  hasData: boolean;
  saved: boolean;
}

const pct = (v: number) => Math.round(v * 10000) / 100;

function PctInput({ label, value, onChange, hint, max = 100 }: { label: string; value: number; onChange: (v: number) => void; hint?: string; max?: number }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <div className="mt-1 flex items-center rounded-lg border border-slate-200 bg-white focus-within:ring-2 focus-within:ring-[var(--brand)]/30">
        <input
          type="number"
          inputMode="decimal"
          step="0.01"
          min={0}
          max={max}
          value={pct(value)}
          onChange={(e) => onChange(Math.min(max, Math.max(0, Number(e.target.value) || 0)) / 100)}
          className="w-full rounded-lg bg-transparent px-3 py-2 text-sm outline-none"
        />
        <span className="pr-3 text-xs text-slate-400">%</span>
      </div>
      {hint && <span className="mt-1 block text-[11px] leading-snug text-slate-400">{hint}</span>}
    </label>
  );
}

function Bars({ series, labels }: { series: { name: string; color: string; rows: YearRow[] }[]; labels?: boolean }) {
  const max = Math.max(1, ...series.flatMap((s) => s.rows.map((r) => r.total)));
  const years = series[0]!.rows.map((r) => r.year);
  return (
    <div>
      <div className="flex h-44 items-end gap-2 sm:gap-3">
        {years.map((y, i) => (
          <div key={y} className="flex h-full flex-1 flex-col justify-end">
            <div className="flex h-full items-end justify-center gap-0.5">
              {series.map((s) => {
                const r = s.rows[i]!;
                return (
                  <div
                    key={s.name}
                    title={`${s.name} ${y}: ${formatBRL(r.total)}`}
                    className="w-full max-w-7 rounded-t transition-all"
                    style={{ height: `${(r.total / max) * 100}%`, background: s.color, minHeight: r.total > 0 ? 2 : 0 }}
                  />
                );
              })}
            </div>
            <span className="mt-1.5 text-center text-[11px] text-slate-500">{y}</span>
          </div>
        ))}
      </div>
      {labels !== false && series.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-600">
          {series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} /> {s.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function SimulationTab(props: SimProps) {
  const toast = useToast();
  const [p, setP] = useState<SimPremises>(props.premises);
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();
  const isSimples = props.regime === 'simples_nacional' || props.regime === 'mei';
  const result = useMemo(() => simulate(props.regime, p), [props.regime, p]);

  const set = <K extends keyof SimPremises>(k: K, v: SimPremises[K]) => {
    setP((old) => ({ ...old, [k]: v }));
    setDirty(true);
  };
  /** Mudou receita ou anexo: volta a usar a alíquota da tabela */
  const setSimples = (patch: Partial<Pick<SimPremises, 'anexo' | 'annualRevenue'>>) => {
    setP((old) => ({ ...old, ...patch, dasManual: null }));
    setDirty(true);
  };
  const setMix = (k: keyof SimPremises['mix'], v: number) => {
    setP((old) => ({ ...old, mix: { ...old.mix, [k]: v } }));
    setDirty(true);
  };
  const mixSum = p.mix.integral + p.mix.reducao_60 + p.mix.reducao_30 + p.mix.zero;

  const save = (thenPdf = false) =>
    start(async () => {
      try {
        await saveSimSettings(props.clientId, p as unknown as Record<string, unknown>);
        setDirty(false);
        toast('Premissas salvas', 'ok');
        if (thenPdf) window.open(`/report/${props.clientId}/simulacao`, '_blank');
      } catch (e) {
        toast((e as Error).message, 'error');
      }
    });

  const reset = () =>
    start(async () => {
      await saveSimSettings(props.clientId, null);
      setP(mergePremises(props.regime, props.derived, null));
      setDirty(false);
      toast('Voltamos às premissas calculadas pelas notas', 'ok');
    });

  const rows = isSimples ? result.simples!.outside.rows : result.rows;
  const focus = result.focus;
  const das = dasOf(p);

  return (
    <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
      <aside className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Calculator className="h-4 w-4 text-[var(--brand)]" /> Premissas
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            {props.hasData ? `Calculadas a partir de ${props.periodLabel}.` : 'Ainda sem notas de venda: preencha o faturamento.'} Ajuste com os números reais do cliente.
          </p>
        </div>

        <label className="block">
          <span className="text-xs font-medium text-slate-600">Faturamento anual</span>
          <div className="mt-1 flex items-center rounded-lg border border-slate-200 bg-white focus-within:ring-2 focus-within:ring-[var(--brand)]/30">
            <span className="pl-3 text-xs text-slate-400">R$</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1000}
              value={Math.round(p.annualRevenue)}
              onChange={(e) => {
                const v = Math.max(0, Number(e.target.value) || 0);
                if (isSimples) setSimples({ annualRevenue: v });
                else set('annualRevenue', v);
              }}
              className="w-full rounded-lg bg-transparent px-2 py-2 text-sm outline-none"
            />
          </div>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <PctInput label="Vendas para empresas" value={p.b2bShare} onChange={(v) => set('b2bShare', v)} />
          <PctInput label="Compras com crédito" value={p.purchasesShare} onChange={(v) => set('purchasesShare', v)} hint="% do faturamento" />
        </div>

        {isSimples ? (
          <div className="space-y-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-600">Anexo da atividade principal</span>
              <select
                value={p.anexo}
                onChange={(e) => setSimples({ anexo: e.target.value as Anexo })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--brand)]/30"
              >
                {ANEXO_KEYS.map((k) => (
                  <option key={k} value={k}>
                    Anexo {k} · {ANEXOS[k].nome}
                  </option>
                ))}
              </select>
            </label>
            <PctInput
              label="Alíquota efetiva do DAS"
              value={das.efetiva}
              onChange={(v) => set('dasManual', v > 0 ? v : null)}
              max={50}
              hint={p.dasManual === null ? `Pela tabela do Anexo ${p.anexo}, ${das.faixa}ª faixa. Edite se o extrato mostrar outra.` : 'Informada por você. Mude a receita ou o anexo para voltar à tabela.'}
            />
            {result.simples?.aboveSublimit && (
              <p className="text-[11px] leading-snug text-amber-700">Acima de R$ 3,6 milhões o ICMS/ISS e o IBS saem do DAS: esta simulação fica incompleta.</p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <PctInput label="PIS/Cofins hoje" value={p.pisCofinsRate} onChange={(v) => set('pisCofinsRate', v)} max={50} hint="% do faturamento, já líquido" />
            <PctInput label="ICMS/ISS hoje" value={p.icmsIssRate} onChange={(v) => set('icmsIssRate', v)} max={50} hint="% do faturamento, já líquido" />
          </div>
        )}

        <div>
          <span className="text-xs font-medium text-slate-600">Mix de vendas por alíquota</span>
          <div className="mt-1 grid grid-cols-2 gap-3">
            <PctInput label="Integral" value={p.mix.integral} onChange={(v) => setMix('integral', v)} />
            <PctInput label="Redução 60%" value={p.mix.reducao_60} onChange={(v) => setMix('reducao_60', v)} />
            <PctInput label="Redução 30%" value={p.mix.reducao_30} onChange={(v) => setMix('reducao_30', v)} />
            <PctInput label="Alíquota zero" value={p.mix.zero} onChange={(v) => setMix('zero', v)} />
          </div>
          {Math.abs(mixSum - 1) > 0.011 && (
            <p className="mt-1.5 text-[11px] text-amber-700">A soma está em {pct(mixSum)}%. O cálculo usa a proporção entre os campos.</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
          <PctInput label="CBS cheia" value={p.cbsRate} onChange={(v) => set('cbsRate', v)} max={50} hint="Referência 2027: 10,5%" />
          <PctInput label="IBS cheio (estimado)" value={p.ibsRate} onChange={(v) => set('ibsRate', v)} max={50} hint="Estimativa CGIBS: 18,7%" />
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <Button onClick={() => save()} disabled={pending || !dirty}>
            <Save className="h-4 w-4" /> Salvar
          </Button>
          <Button variant="outline" onClick={reset} disabled={pending} title="Voltar às premissas calculadas pelas notas">
            <RotateCcw className="h-4 w-4" /> Recalcular pelas notas
          </Button>
        </div>
      </aside>

      <section className="space-y-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{isSimples ? 'Resultado por ano, nas regras de 2027 e 2028' : 'Resultado em 2033 (reforma completa)'}</p>
          <p className="mt-2 text-lg font-semibold text-slate-900 sm:text-xl">{result.headline}</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-[11px] text-slate-500">{isSimples ? 'DAS hoje (ano)' : 'Tributos sobre consumo hoje'}</p>
              <p className="mt-0.5 text-base font-bold text-slate-900">{formatBRL(result.baseline)}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-[11px] text-slate-500">{isSimples ? 'DAS + IBS/CBS por fora (ano)' : 'Estimativa em 2033'}</p>
              <p className="mt-0.5 text-base font-bold text-slate-900">{formatBRL(focus.total)}</p>
            </div>
            <div className={`rounded-lg p-3 ${focus.delta > 0 ? 'bg-red-50' : 'bg-emerald-50'}`}>
              <p className="text-[11px] text-slate-500">Diferença por ano</p>
              <p className={`mt-0.5 text-base font-bold ${focus.delta > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                {focus.delta > 0 ? '+' : ''}
                {formatBRL(focus.delta)}
              </p>
            </div>
          </div>
          {isSimples && result.simples && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500">Crédito que os clientes PJ recebem — ficando no Simples</p>
                <p className="mt-0.5 text-base font-bold text-slate-900">{formatBRL(result.simples.inside.creditNow)}/ano</p>
              </div>
              <div className="rounded-lg border border-[var(--brand)]/30 bg-[var(--brand)]/5 p-3">
                <p className="text-[11px] text-slate-500">Crédito que os clientes PJ recebem — IBS/CBS por fora</p>
                <p className="mt-0.5 text-base font-bold text-slate-900">{formatBRL(result.simples.outside.creditNow)}/ano</p>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 sm:col-span-2">
                A escolha vale por semestre e pode ser refeita. Próxima janela: <strong>{proximaJanela().texto}</strong>. O custo extra considera que o preço de venda não muda.
              </p>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
          <h3 className="mb-4 text-sm font-semibold text-slate-900">{isSimples ? "DAS e IBS/CBS por ano" : "Imposto sobre consumo por ano"}</h3>
          <Bars
            series={
              isSimples
                ? [
                    { name: 'Ficar no Simples', color: '#94a3b8', rows: result.simples!.inside.rows },
                    { name: 'IBS/CBS por fora', color: 'var(--brand)', rows: result.simples!.outside.rows },
                  ]
                : [{ name: 'Total', color: 'var(--brand)', rows: result.rows }]
            }
          />
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[520px] text-right text-xs">
              <thead className="text-slate-500">
                <tr className="border-b border-slate-100">
                  <th className="py-2 text-left font-medium">Ano</th>
                  <th className="py-2 font-medium">{isSimples ? 'DAS' : 'PIS/Cofins + ICMS/ISS'}</th>
                  <th className="py-2 font-medium">CBS</th>
                  <th className="py-2 font-medium">IBS</th>
                  <th className="py-2 font-medium">Total</th>
                  <th className="py-2 font-medium">Diferença</th>
                </tr>
              </thead>
              <tbody className="text-slate-800">
                {rows.map((r) => (
                  <tr key={r.year} className="border-b border-slate-50">
                    <td className="py-2 text-left font-medium">{r.year}</td>
                    <td className="py-2">{formatBRL(r.oldTaxes)}</td>
                    <td className="py-2">{formatBRL(r.cbs)}</td>
                    <td className="py-2">{formatBRL(r.ibs)}</td>
                    <td className="py-2 font-semibold">{formatBRL(r.total)}</td>
                    <td className={`py-2 ${r.delta > 0 ? 'text-red-600' : r.delta < 0 ? 'text-emerald-600' : 'text-slate-400'}`}>
                      {r.delta > 0 ? '+' : ''}
                      {formatBRL(r.delta)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] text-slate-400">
              {isSimples && <>Tabela do cenário &ldquo;IBS/CBS por fora do Simples&rdquo;. </>}2027 conta a cobrança a partir de 1º de março.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex gap-2 text-xs leading-relaxed text-slate-600">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            Estimativa com as premissas acima. A alíquota do IBS ainda não é definitiva e as alíquotas da CBS são revistas todo ano.
          </p>
          <Button variant="dark" className="shrink-0" onClick={() => save(true)} disabled={pending}>
            <FileText className="h-4 w-4" /> Salvar e gerar PDF para o cliente
          </Button>
        </div>
      </section>
    </div>
  );
}
