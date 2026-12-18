import { notFound } from 'next/navigation';
import { monthLabel, ReportFrame, ScoreLine } from '@/components/report/report-frame';
import { SEMAPHORE } from '@/components/ui/badges';
import { formatBRL, formatCnpj, REGIME_LABEL } from '@/lib/format';
import { appName, appUrl, getContext, type ClientRow } from '@/lib/session';

export const metadata = { title: 'Relatório mensal — Reforma Tributária' };

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export default async function MonthlyReport({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mes?: string }> }) {
  const { id } = await params;
  const { mes } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { supabase, office } = await getContext();
  const { data: client } = await supabase.from('clients').select('*').eq('id', id).maybeSingle<ClientRow>();
  if (!client) notFound();

  const ref = mes && /^\d{4}-\d{2}$/.test(mes) ? new Date(`${mes}-15T12:00:00Z`) : new Date();
  const y = ref.getUTCFullYear();
  const m = ref.getUTCMonth();
  const monthStart = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  const monthEnd = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
  const histStart = new Date(Date.UTC(y, m - 5, 1)).toISOString().slice(0, 10);

  const [{ data: snaps }, { data: pending }, { count: fixedCount }, { data: batches }] = await Promise.all([
    supabase.from('score_snapshots').select('taken_on, health_score, open_issues').eq('client_id', id).gte('taken_on', histStart).lte('taken_on', monthEnd).order('taken_on'),
    supabase.from('client_product_findings').select('description, severity, simple_message, total_value').eq('client_id', id).neq('severity', 'ok').eq('fixed', false).order('total_value', { ascending: false }).limit(8),
    supabase.from('client_product_findings').select('item_code', { count: 'exact', head: true }).eq('client_id', id).neq('severity', 'ok').eq('fixed', true),
    supabase.from('audit_batches').select('total_files, created_at').eq('client_id', id).gte('created_at', monthStart).lte('created_at', `${monthEnd}T23:59:59`),
  ]);

  // Último registro de cada mês
  const byMonth = new Map<string, { score: number | null; open: number }>();
  for (const s of snaps ?? []) byMonth.set(String(s.taken_on).slice(0, 7), { score: s.health_score, open: s.open_issues });
  const points = [...byMonth.entries()].map(([k, v]) => ({ label: `${MONTHS[Number(k.slice(5)) - 1]}/${k.slice(2, 4)}`, score: v.score }));
  const first = [...byMonth.values()][0];
  const startOpen = first?.open ?? client.open_issues;
  const sem = SEMAPHORE[client.semaphore_status];
  const files = (batches ?? []).reduce((a, b) => a + (b.total_files ?? 0), 0);
  const portal = `${await appUrl()}/portal/${client.portal_token}`;

  return (
    <ReportFrame
      office={office}
      subtitle="Relatório mensal · Preparação para IBS e CBS"
      period={monthLabel(ref)}
      footer={`Relatório preparado por ${office.name}. Acompanhe a lista atualizada em ${portal}. Tecnologia por ${appName()}.`}
    >
      <section className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">Empresa</p>
          <h1 className="mt-0.5 text-xl font-bold text-slate-900">{client.company_name}</h1>
          <p className="text-sm text-slate-500">CNPJ {formatCnpj(client.cnpj)} · {REGIME_LABEL[client.tax_regime]}</p>
        </div>
        <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${sem.bg} ${sem.text} ${sem.border}`}>{sem.label}</span>
      </section>

      <section className="grid grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] text-slate-500">Índice de prontidão</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{client.health_score ?? '—'}/100</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] text-slate-500">Produtos corrigidos</p>
          <p className="mt-1 text-xl font-bold text-emerald-600">{fixedCount ?? 0}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] text-slate-500">Ainda pendentes</p>
          <p className="mt-1 text-xl font-bold text-red-600">{client.open_issues}</p>
          {startOpen !== client.open_issues && <p className="text-[10px] text-slate-500">eram {startOpen}</p>}
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] text-slate-500">Notas analisadas no mês</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{files}</p>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-bold text-slate-900">Evolução (últimos 6 meses)</h2>
        <ScoreLine points={points} color={office.primary_color} />
        <p className="mt-1 text-[10px] text-slate-500">Linhas tracejadas: 70 (atenção) e 85 (pronto).</p>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-bold text-slate-900">O que falta corrigir</h2>
        {(pending ?? []).length === 0 ? (
          <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">Nenhuma pendência aberta. A empresa está pronta para emitir notas com IBS e CBS.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {(pending ?? []).map((p, i) => (
              <li key={i} className="flex items-start justify-between gap-4 px-4 py-2.5 text-[12px]">
                <div>
                  <p className="font-semibold text-slate-900">{p.description}</p>
                  <p className="text-slate-600">{p.simple_message}</p>
                </div>
                <span className={`shrink-0 font-semibold ${p.severity === 'critico' ? 'text-red-600' : 'text-amber-600'}`}>{p.severity === 'critico' ? 'Urgente' : 'Atenção'}</span>
              </li>
            ))}
          </ul>
        )}
        {client.open_issues > 8 && <p className="mt-1.5 text-[10px] text-slate-500">Mostrando os 8 de maior valor. Lista completa no portal.</p>}
      </section>

      {client.total_revenue > 0 && (
        <p className="text-[11px] text-slate-500">Faturamento analisado nas notas: {formatBRL(client.total_revenue)}.</p>
      )}
    </ReportFrame>
  );
}
