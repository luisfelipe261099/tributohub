import { proximaJanela } from '@/lib/fiscal/simples';
import { notFound } from 'next/navigation';
import { OfficeMark } from '@/components/office-mark';
import { SEMAPHORE } from '@/components/ui/badges';
import { artigo } from '@/lib/artigo';
import { formatBRL, formatCnpj, formatNcm, REGIME_LABEL } from '@/lib/format';
import { appName, getContext, type ClientRow } from '@/lib/session';
import { PrintButton } from './print-button';

export const metadata = { title: 'Diagnóstico Reforma Tributária' };

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { supabase, office } = await getContext();
  const { data: client } = await supabase.from('clients').select('*').eq('id', id).maybeSingle<ClientRow>();
  if (!client) notFound();
  const { data: top } = await supabase
    .from('client_product_findings')
    .select('description, ncm, severity, found_cclasstrib, suggested_cclasstrib, total_value, simple_message')
    .eq('client_id', id)
    .neq('severity', 'ok')
    .eq('fixed', false)
    .order('total_value', { ascending: false })
    .limit(5);

  const sem = SEMAPHORE[client.semaphore_status];
  const pct = client.b2b_revenue_percent === null ? null : Number(client.b2b_revenue_percent);
  const threshold = Number(office.b2b_threshold_percent);
  const monthRaw = new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });
  const month = monthRaw.charAt(0).toUpperCase() + monthRaw.slice(1);

  return (
    <div className="min-h-screen bg-slate-100 py-8 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] justify-end gap-2 px-4">
        <PrintButton color={office.primary_color} />
      </div>
      <article className="mx-auto max-w-[210mm] space-y-6 bg-white p-10 shadow-lg print:max-w-none print:p-0 print:shadow-none" style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}>
        <header className="flex items-center justify-between border-b-2 pb-5" style={{ borderColor: office.primary_color }}>
          <div className="flex items-center gap-3">
            <OfficeMark name={office.name} logoUrl={office.logo_url} color={office.primary_color} size={44} />
            <div>
              <p className="text-base font-bold text-slate-900">{office.name}</p>
              <p className="text-xs text-slate-500">Diagnóstico Estratégico · Reforma Tributária 2027</p>
            </div>
          </div>
          <span className="text-xs text-slate-400">{month}</span>
        </header>

        <section>
          <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">Empresa Analisada</p>
          <h1 className="mt-0.5 text-xl font-bold text-slate-900">{client.company_name}</h1>
          <p className="text-sm text-slate-500">
            CNPJ {formatCnpj(client.cnpj)} · {REGIME_LABEL[client.tax_regime]}
          </p>
        </section>

        {pct !== null && client.tax_regime === 'simples_nacional' && (
          <section className={`rounded-xl border p-4 ${pct > threshold ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-slate-50'}`}>
            <p className={`text-xs font-bold uppercase ${pct > threshold ? 'text-red-700' : 'text-slate-600'}`}>Principal Achado Comercial</p>
            <p className="mt-1 text-sm text-slate-900">
              <strong>{Math.round(pct)}% das vendas</strong> analisadas são para outras empresas (PJ).
              {pct > threshold
                ? ` A partir de março de 2027, esses compradores vão comparar quanto crédito de IBS/CBS cada fornecedor transfere. Recomendamos simular o recolhimento de IBS/CBS por fora do Simples (Simples Híbrido) antes da próxima janela de escolha: ${proximaJanela().texto}.`
                : ' A concentração em PJ está abaixo do nível que justifica rever o regime agora.'}
            </p>
          </section>
        )}

        <section className="grid grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs text-slate-500">Índice de Prontidão</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{client.health_score ?? '—'}/100</p>
          </div>
          <div className={`rounded-xl border p-4 ${sem.bg} ${sem.border}`}>
            <p className="text-xs text-slate-500">Semáforo</p>
            <p className={`mt-1 text-2xl font-bold ${sem.text}`}>{sem.label}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs text-slate-500">Ajustes no Cadastro</p>
            <p className="mt-1 text-2xl font-bold text-red-600">{client.open_issues} produto(s)</p>
          </div>
        </section>

        {(top ?? []).length > 0 && (
          <section>
            <p className="mb-2 text-xs font-semibold tracking-wider text-slate-400 uppercase">Maiores pendências por valor</p>
            <table className="w-full text-left text-xs">
              <tbody className="divide-y divide-slate-100">
                {top!.map((t, i) => (
                  <tr key={i}>
                    <td className="py-2 pr-2">
                      <span className={`mr-2 inline-block h-2 w-2 rounded-full ${t.severity === 'critico' ? 'bg-red-500' : 'bg-amber-500'}`} />
                      {t.description} <span className="font-mono text-slate-400">{formatNcm(t.ncm)}</span>
                    </td>
                    <td className="py-2 font-mono whitespace-nowrap text-slate-500">
                      {t.found_cclasstrib || 'sem tag'} → {t.suggested_cclasstrib ?? '—'}
                    </td>
                    <td className="py-2 text-right font-semibold whitespace-nowrap">{formatBRL(t.total_value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <footer className="space-y-2 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-500">
          <p>
            Diagnóstico preparado pela equipe {artigo(office.name, 'da', 'do')} <strong>{office.name}</strong>
            {office.whatsapp ? ` (${office.whatsapp})` : ''} com base nos XMLs de notas fiscais enviados. Não substitui a análise individual do contador responsável.
          </p>
          <p className="text-[10px] text-slate-400">Tecnologia por {appName()}</p>
        </footer>
      </article>
    </div>
  );
}
