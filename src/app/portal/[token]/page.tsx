import { AlertTriangle, Clock, Download, Lock, MessageCircle } from 'lucide-react';
import { notFound } from 'next/navigation';
import { OfficeMark } from '@/components/office-mark';
import { SEMAPHORE, type SemaphoreKey } from '@/components/ui/badges';
import { formatBRL, formatCnpj, formatDateTime, formatNcm, REGIME_LABEL, whatsappLink } from '@/lib/format';
import { appName } from '@/lib/session';
import { ScoreLine } from '@/components/report/report-frame';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Portal de Adequação 2027', robots: { index: false, follow: false } };

interface PortalData {
  office: { name: string; logo_url: string | null; primary_color: string; whatsapp: string | null };
  client: {
    company_name: string;
    cnpj: string;
    tax_regime: keyof typeof REGIME_LABEL;
    health_score: number | null;
    semaphore_status: SemaphoreKey;
    open_issues: number;
    last_audit_at: string | null;
  };
  settings: { showCsvDownload: boolean; showTechnicalCodes: boolean; showValues: boolean };
  history?: { date: string; score: number | null; open: number }[];
  fixed_count?: number;
  items: {
    description: string | null;
    severity: 'atencao' | 'critico';
    simple_message: string | null;
    ncm?: string | null;
    found_cclasstrib?: string | null;
    suggested_cclasstrib?: string | null;
    total_value?: number | null;
  }[];
}

export default async function PortalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f]{32,128}$/i.test(token)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.rpc('portal_get', { p_token: token });
  if (!data) notFound();
  const { office, client, settings, items, history = [], fixed_count = 0 } = data as PortalData;
  const sem = SEMAPHORE[client.semaphore_status];
  const wa = whatsappLink(office.whatsapp, `Olá! Sou da empresa ${client.company_name} e vi o portal de adequação à Reforma Tributária.`);

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-16 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <OfficeMark name={office.name} logoUrl={office.logo_url} color={office.primary_color} size={36} />
            <div>
              <p className="text-sm leading-tight font-semibold text-slate-900">{office.name}</p>
              <p className="text-xs text-slate-500">Portal de Adequação 2027</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
            <Lock className="h-3 w-3" /> Acesso Seguro
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-6 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-medium tracking-wider text-slate-500 uppercase">Status da sua empresa</p>
              <h1 className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">{client.company_name}</h1>
              <p className="mt-0.5 text-sm text-slate-500">
                CNPJ: {formatCnpj(client.cnpj)} · {REGIME_LABEL[client.tax_regime]}
              </p>
            </div>
            <div className="flex flex-col items-start sm:items-end">
              <span className="mb-1 text-xs text-slate-500">Índice de Prontidão</span>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-bold text-slate-900">{client.health_score ?? '—'}</span>
                <span className="text-sm text-slate-400">/100</span>
              </div>
            </div>
          </div>

          <div className={`mt-6 flex items-start gap-4 rounded-xl border p-4 sm:p-5 ${sem.bg} ${sem.border}`}>
            <span className={`mt-1 flex h-4 w-4 shrink-0 rounded-full ring-4 ring-white ${sem.dot}`} />
            <div>
              <h2 className={`text-base font-semibold ${sem.text}`}>
                {client.semaphore_status === 'vermelho'
                  ? `Atenção: ${client.open_issues} produto(s) para ajustar antes de março de 2027`
                  : client.semaphore_status === 'amarelo'
                    ? 'Quase lá: poucos itens para revisar'
                    : client.semaphore_status === 'verde'
                      ? 'Tudo pronto para a Reforma Tributária!'
                      : 'Análise em preparação'}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-700">
                {client.semaphore_status === 'sem_dados'
                  ? 'Seu escritório ainda está analisando as notas fiscais. Volte em breve.'
                  : 'Nossa equipe analisou suas últimas notas fiscais. Separamos abaixo, sem termos complicados, o que precisa ser ajustado no seu sistema de vendas antes de 1º de março de 2027, quando começa a cobrança dos novos impostos.'}
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            {settings.showCsvDownload && items.length > 0 && (
              <a
                href={`/portal/${token}/csv`}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-sm transition hover:opacity-95"
                style={{ backgroundColor: office.primary_color }}
              >
                <Download className="h-4 w-4" /> Baixar Planilha de Correção (CSV)
              </a>
            )}
            {wa && (
              <a
                href={wa}
                target="_blank"
                rel="noreferrer"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 transition hover:bg-slate-50"
              >
                <MessageCircle className="h-4 w-4 text-emerald-600" /> Falar com a Contabilidade no WhatsApp
              </a>
            )}
          </div>
        </div>

        {history.length >= 2 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Sua evolução</h2>
              {fixed_count > 0 && <span className="text-xs font-medium text-emerald-700">{fixed_count} produto(s) já corrigido(s)</span>}
            </div>
            <ScoreLine
              color={office.primary_color}
              points={history.map((h) => ({ label: h.date.slice(8, 10) + '/' + h.date.slice(5, 7), score: h.score }))}
            />
          </div>
        )}

        {items.length > 0 && (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-sm font-semibold text-slate-900 sm:text-base">O que precisa ser ajustado</h3>
              <span className="text-xs font-medium text-slate-500">Atualizado {formatDateTime(client.last_audit_at)}</span>
            </div>
            <div className="divide-y divide-slate-100">
              {items.map((item, i) => {
                const crit = item.severity === 'critico';
                return (
                  <div key={i} className="flex items-start gap-4 p-5 sm:px-6">
                    <div className={`mt-0.5 shrink-0 rounded-lg p-2 ${crit ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-600'}`}>
                      {crit ? <AlertTriangle className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-slate-900">{item.description}</p>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${crit ? 'border-red-200 bg-red-50 text-red-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}
                        >
                          {crit ? 'Prioridade Alta' : 'Revisão'}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-slate-600">{item.simple_message}</p>
                      {(item.ncm !== undefined && item.ncm !== null) || (item.total_value !== undefined && item.total_value !== null) ? (
                        <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
                          {item.ncm && (
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono">
                              NCM {formatNcm(item.ncm)} → {item.suggested_cclasstrib ?? '—'}
                            </span>
                          )}
                          {item.total_value !== null && item.total_value !== undefined && <span>Volume: {formatBRL(item.total_value)}</span>}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <footer className="pt-4 text-center">
          <p className="text-xs text-slate-400">
            Tecnologia por <span className="font-semibold text-slate-500">{appName()}</span> · Hub de Transição Tributária
          </p>
        </footer>
      </main>
    </div>
  );
}
