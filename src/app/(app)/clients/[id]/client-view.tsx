'use client';
import {
  AlertTriangle, ArrowLeft, CheckCircle2, Copy, ExternalLink, Eye, FileSpreadsheet, FileText, MessageCircle,
  Printer, RefreshCw, Trash2, UploadCloud,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, useTransition } from 'react';
import { OfficeMark } from '@/components/office-mark';
import { SEMAPHORE, SemaphoreBadge, SeverityBadge } from '@/components/ui/badges';
import { Button, buttonClass } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { artigo } from '@/lib/artigo';
import { formatBRL, formatCnpj, formatDateTime, formatNcm, REGIME_LABEL } from '@/lib/format';
import type { ProductFinding } from '@/lib/fiscal/output/outputs';
import type { ClientRow, Office } from '@/lib/session';
import { SimulationTab, type SimProps } from './simulation-tab';
import { SuppliersTab } from './suppliers-tab';
import { TasksTab, type MemberOption, type TaskRow } from './tasks-tab';
import { proximaJanela } from '@/lib/fiscal/simples';
import type { SupplierRow } from '@/lib/fiscal/simulate';
import { deleteClientAction, regeneratePortalToken, setItemsFixed, updatePortalSettings } from '../actions';

type Finding = ProductFinding & { fixed: boolean };
interface Batch {
  id: string;
  created_at: string;
  status: string;
  total_files: number;
  parsed_files: number;
  failed_files: number;
  ignored_files: number;
  total_items: number;
  total_issues: number;
  error_message: string | null;
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function ClientView(props: {
  client: ClientRow;
  office: Office;
  findings: Finding[];
  batches: Batch[];
  portalUrl: string;
  whatsappMessage: string;
  appName: string;
  initialTab: 'diagnostico' | 'simulacao' | 'fornecedores' | 'radar' | 'portal' | 'tarefas';
  isNew: boolean;
  sim: SimProps;
  suppliers: { rows: SupplierRow[]; totals: { purchases: number; lost: number; simplesPurchases: number }; annualized: boolean };
  tasks: TaskRow[];
  members: MemberOption[];
}) {
  const { client, office, findings, batches, portalUrl } = props;
  const toast = useToast();
  const [tab, setTab] = useState(props.initialTab);
  const [filter, setFilter] = useState<'todos' | 'critico' | 'atencao' | 'ok'>('todos');
  const [waOpen, setWaOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [settings, setSettings] = useState(client.portal_settings);
  const [pending, start] = useTransition();
  const threshold = Number(office.b2b_threshold_percent);
  const pct = client.b2b_revenue_percent === null ? null : Number(client.b2b_revenue_percent);

  const counts = useMemo(() => {
    const open = findings.filter((f) => !f.fixed);
    return {
      todos: findings.length,
      critico: open.filter((f) => f.severity === 'critico').length,
      atencao: open.filter((f) => f.severity === 'atencao').length,
      ok: findings.filter((f) => f.severity === 'ok' || f.fixed).length,
    };
  }, [findings]);

  const shown = useMemo(
    () =>
      filter === 'todos'
        ? findings
        : filter === 'ok'
          ? findings.filter((f) => f.severity === 'ok' || f.fixed)
          : findings.filter((f) => f.severity === filter && !f.fixed),
    [findings, filter],
  );

  const copyLink = async () => toast((await copy(portalUrl)) ? 'Link mágico do Portal copiado!' : 'Não foi possível copiar', 'ok');

  return (
    <div className="space-y-6">
      <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-slate-900">
        <ArrowLeft className="h-3.5 w-3.5" /> Voltar para Carteira de Clientes
      </Link>

      {props.isNew && batches.length === 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700 shadow-xs">
          <UploadCloud className="h-5 w-5 text-[var(--brand)]" />
          Cliente cadastrado! Agora clique em <strong>Novo Upload de XML (.zip)</strong> no topo para gerar o diagnóstico.
        </div>
      )}

      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 lg:flex-row lg:items-center">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{client.company_name}</h1>
            <SemaphoreBadge status={client.semaphore_status} />
          </div>
          <p className="text-sm text-slate-500">
            CNPJ: <span className="font-mono">{formatCnpj(client.cnpj)}</span> · {REGIME_LABEL[client.tax_regime]} · Score{' '}
            <span className="font-bold text-slate-900">{client.health_score ?? '—'}/100</span> · Última auditoria {formatDateTime(client.last_audit_at)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" onClick={copyLink}>
            <Copy className="h-4 w-4" /> Copiar Link do Portal
          </Button>
          <a href={`/report/${client.id}/mensal`} target="_blank" rel="noreferrer" className={buttonClass('outline')}>
            <FileText className="h-4 w-4" /> Relatório do mês
          </a>
          <a href={portalUrl} target="_blank" rel="noreferrer" className={buttonClass('brand')}>
            <Eye className="h-4 w-4" /> Ver como Cliente
          </a>
        </div>
      </div>

      <div className="flex gap-6 overflow-x-auto border-b border-slate-200">
        {(
          [
            ['diagnostico', 'Diagnóstico & Auto-Correção'],
            ['simulacao', 'Simulação de Impacto'],
            ['fornecedores', 'Fornecedores'],
            ['radar', 'Radar Comercial B2B'],
            ['portal', 'Portal do Cliente'],
            ['tarefas', `Tarefas${props.tasks.filter((t) => !t.done).length ? ` (${props.tasks.filter((t) => !t.done).length})` : ''}`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`cursor-pointer border-b-2 pb-3 text-sm font-medium whitespace-nowrap transition ${tab === id ? 'border-[var(--brand)] text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'diagnostico' && (
        <div className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="inline-flex self-start rounded-lg border border-slate-200 bg-slate-100 p-1">
              {(
                [
                  ['todos', 'Todos'],
                  ['critico', 'Crítico'],
                  ['atencao', 'Atenção'],
                  ['ok', 'OK'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setFilter(id)}
                  className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition ${filter === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                >
                  {label} <span className="text-slate-400">{counts[id]}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={`/api/clients/${client.id}/csv`} className={buttonClass('outline', 'md', 'text-xs font-semibold')}>
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Baixar CSV de De-Para
              </a>
              <Button variant="whatsapp" className="text-xs font-semibold" onClick={() => setWaOpen(true)}>
                <MessageCircle className="h-4 w-4" /> Copiar msg WhatsApp
              </Button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    <th className="px-5 py-3">NCM / Descrição</th>
                    <th className="px-4 py-3">cClassTrib Encontrado → Sugerido</th>
                    <th className="px-4 py-3">Severidade</th>
                    <th className="px-4 py-3">Valor</th>
                    <th className="px-5 py-3">Motivo</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {shown.map((f) => {
                    const changed = f.severity !== 'ok' && f.suggested_cclasstrib && f.found_cclasstrib !== f.suggested_cclasstrib;
                    return (
                      <tr key={`${f.item_code}|${f.ncm}|${f.found_cclasstrib}`} className={`hover:bg-slate-50/60 ${f.fixed ? 'opacity-50' : ''}`}>
                        <td className="max-w-[240px] px-5 py-3.5">
                          <span className="block font-mono text-xs text-slate-500">
                            {formatNcm(f.ncm) || '—'} · {f.item_code}
                          </span>
                          <span className="text-xs font-medium text-slate-900 sm:text-sm">{f.description}</span>
                          <span className="block text-[11px] text-slate-400">{f.occurrences} ocorrência(s)</span>
                        </td>
                        <td className="px-4 py-3.5 text-xs whitespace-nowrap">
                          <div className="flex flex-col gap-1">
                            <span className={changed ? 'text-slate-500 line-through' : 'text-slate-600'}>{f.found_cclasstrib || 'Sem tag IBS/CBS'}</span>
                            {f.suggested_cclasstrib && (
                              <span className="w-fit rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">{f.suggested_cclasstrib}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {f.fixed ? <span className="text-xs font-medium text-slate-500">Corrigido</span> : <SeverityBadge severity={f.severity} />}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-semibold whitespace-nowrap text-slate-800">{formatBRL(f.total_value)}</td>
                        <td className="max-w-xs px-5 py-3.5 text-xs text-slate-600">{f.issue_message}</td>
                        <td className="px-4 py-3.5 text-right">
                          {f.severity !== 'ok' && (
                            <button
                              disabled={pending}
                              onClick={() =>
                                start(async () => {
                                  await setItemsFixed(client.id, f.item_code, f.ncm, !f.fixed);
                                  toast(f.fixed ? 'Item reaberto' : 'Item marcado como corrigido');
                                })
                              }
                              className="cursor-pointer rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium whitespace-nowrap text-slate-600 hover:bg-slate-50"
                            >
                              {f.fixed ? 'Reabrir' : 'Marcar corrigido'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {shown.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-6 py-10 text-center text-sm text-slate-500">
                        {findings.length === 0 ? 'Nenhum XML auditado ainda para este cliente. Use “Novo Upload de XML” no topo.' : 'Nada neste filtro.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {batches.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="mb-3 text-sm font-semibold text-slate-900">Últimos lotes enviados</h3>
              <ul className="divide-y divide-slate-100 text-xs text-slate-600">
                {batches.map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>{formatDateTime(b.created_at)}</span>
                    <span>
                      {b.parsed_files}/{b.total_files} XMLs lidos · {b.total_items} itens · {b.total_issues} pendência(s)
                      {b.ignored_files > 0 && ` · ${b.ignored_files} ignorado(s)`}
                      {b.failed_files > 0 && ` · ${b.failed_files} com erro`}
                    </span>
                    <span className={b.status === 'done' ? 'text-emerald-600' : b.status === 'error' ? 'text-red-600' : 'text-amber-600'}>
                      {b.status === 'done' ? 'Concluído' : b.status === 'error' ? `Erro: ${b.error_message ?? ''}` : 'Processando'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex justify-end">
            <button onClick={() => setConfirmDelete(true)} className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-400 hover:text-red-600">
              <Trash2 className="h-3.5 w-3.5" /> Excluir cliente
            </button>
          </div>
        </div>
      )}

      {tab === 'simulacao' && <SimulationTab {...props.sim} />}
      {tab === 'fornecedores' && (
        <SuppliersTab
          rows={props.suppliers.rows}
          totals={props.suppliers.totals}
          annualized={props.suppliers.annualized}
          isSimplesClient={client.tax_regime === 'simples_nacional' || client.tax_regime === 'mei'}
        />
      )}
      {tab === 'tarefas' && <TasksTab clientId={client.id} assignedTo={client.assigned_to} tasks={props.tasks} members={props.members} />}

      {tab === 'radar' && (
        <div className="space-y-6">
          {pct === null ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Envie os XMLs de venda do cliente para calcular o perfil B2B.</div>
          ) : (
            <div
              className={`flex flex-col justify-between gap-4 rounded-xl border p-5 sm:flex-row sm:items-center sm:p-6 ${client.b2b_opportunity ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-white'}`}
            >
              <div className="flex items-start gap-3.5">
                <div className={`shrink-0 rounded-lg p-2.5 ${client.b2b_opportunity ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}`}>
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <span className={`text-[11px] font-bold tracking-wider uppercase ${client.b2b_opportunity ? 'text-red-700' : 'text-slate-500'}`}>
                    {client.b2b_opportunity ? 'Alerta de Risco Comercial B2B' : 'Perfil de vendas'}
                  </span>
                  <h2 className={`mt-0.5 text-base font-bold sm:text-lg ${client.b2b_opportunity ? 'text-red-950' : 'text-slate-900'}`}>
                    {Math.round(pct)}% do faturamento auditado é para clientes PJ
                    {client.b2b_opportunity && ' — risco de perda de competitividade'}
                  </h2>
                  <p className={`mt-1 text-sm ${client.b2b_opportunity ? 'text-red-800/90' : 'text-slate-600'}`}>
                    {client.tax_regime !== 'simples_nacional'
                      ? 'Empresa fora do Simples Nacional: o comprador PJ já aproveita crédito integral de IBS/CBS.'
                      : client.b2b_opportunity
                        ? `Acima do limite de ${threshold}%. No Simples padrão, o comprador PJ só aproveita como crédito o IBS/CBS recolhido dentro do DAS. Vale simular o recolhimento “por fora” (Simples Híbrido) antes da próxima janela de escolha: ${proximaJanela().texto}.`
                        : `Abaixo do limite de ${threshold}% configurado no escritório.`}
                  </p>
                </div>
              </div>
              <a href={`/report/${client.id}`} target="_blank" rel="noreferrer" className={buttonClass('brand', 'md', 'shrink-0 font-semibold')}>
                <FileText className="h-4 w-4" /> Gerar PDF White-Label
              </a>
            </div>
          )}

          {pct !== null && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
                <h3 className="text-sm font-semibold text-slate-900">Para quem a empresa vende</h3>
                <p className="mt-0.5 text-xs text-slate-500">Base: {formatBRL(client.total_revenue)} em notas de venda auditadas</p>
                <div className="mt-6 space-y-5">
                  {[
                    { label: 'Empresas (PJ) — B2B', value: pct, cls: client.b2b_opportunity ? 'bg-red-400' : 'bg-[var(--brand)]' },
                    { label: 'Consumidor final (PF) — B2C', value: 100 - pct, cls: 'bg-emerald-500' },
                  ].map((b) => (
                    <div key={b.label}>
                      <div className="mb-1.5 flex justify-between text-xs">
                        <span className="font-medium text-slate-700">{b.label}</span>
                        <span className="font-bold text-slate-900">{b.value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</span>
                      </div>
                      <div className="h-4 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full rounded-full ${b.cls}`} style={{ width: `${b.value}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
                  Limite de oportunidade configurado em White-Label: {threshold}% de vendas para PJ.
                </p>
              </div>
              <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Argumento para Venda de Consultoria</h3>
                  <ul className="mt-4 space-y-3 text-sm text-slate-600">
                    {[
                      <>Use o PDF com a marca {artigo(office.name, 'da', 'do')} <strong>{office.name}</strong> para agendar uma reunião estratégica de 20 minutos.</>,
                      <>Mostre quanto do faturamento depende de compradores PJ que, a partir de março de 2027, vão comparar o crédito de IBS/CBS de cada fornecedor.</>,
                      <>Simule os dois cenários (Simples padrão × recolhimento por fora) e leve a recomendação antes da próxima janela: {proximaJanela().texto}.</>,
                    ].map((t, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <a href={`/report/${client.id}`} target="_blank" rel="noreferrer" className={buttonClass('dark', 'md', 'mt-6 w-full')}>
                  <Printer className="h-4 w-4" /> Abrir Relatório PDF de 1 Página
                </a>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'portal' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Link Mágico do Cliente (Sem Senha)</h3>
              <p className="mt-1 text-sm text-slate-500">
                Envie este link para o empresário acompanhar o status da empresa e baixar a planilha de correção sem precisar chamar sua equipe.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input readOnly value={portalUrl} className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700" />
              <Button variant="outline" size="sm" onClick={copyLink}>
                <Copy className="h-3.5 w-3.5" /> Copiar
              </Button>
            </div>
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">O que o cliente pode ver no portal</p>
              {(
                [
                  ['showCsvDownload', 'Permitir download da Planilha de Correção (CSV)'],
                  ['showTechnicalCodes', 'Exibir códigos técnicos (NCM e cClassTrib)'],
                  ['showValues', 'Exibir valores financeiros das notas'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex cursor-pointer items-center justify-between py-1">
                  <span className="text-sm text-slate-700">{label}</span>
                  <input
                    type="checkbox"
                    checked={settings[key]}
                    disabled={pending}
                    onChange={(e) => {
                      const next = { ...settings, [key]: e.target.checked };
                      setSettings(next);
                      start(async () => {
                        await updatePortalSettings(client.id, next);
                        toast('Configuração do portal salva');
                      });
                    }}
                    className="h-4 w-4 rounded accent-slate-900"
                  />
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={portalUrl} target="_blank" rel="noreferrer" className={buttonClass('brand', 'md', 'flex-1')}>
                <ExternalLink className="h-4 w-4" /> Abrir Portal Semáforo
              </a>
              <Button
                variant="outline"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await regeneratePortalToken(client.id);
                    toast('Novo link gerado. O link antigo parou de funcionar.');
                  })
                }
              >
                <RefreshCw className="h-4 w-4" /> Gerar novo link
              </Button>
            </div>
          </div>
          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-100/80 p-6 text-center">
            <div className="w-full max-w-xs rounded-xl border border-slate-200 bg-white p-5 text-left shadow-sm">
              <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
                <OfficeMark name={office.name} logoUrl={office.logo_url} color={office.primary_color} size={24} />
                <span className="truncate text-xs font-semibold text-slate-900">{office.name}</span>
              </div>
              <p className="text-xs text-slate-500">{client.company_name}</p>
              <div className={`mt-2 rounded-lg border p-2.5 text-[11px] font-medium ${SEMAPHORE[client.semaphore_status].bg} ${SEMAPHORE[client.semaphore_status].border} ${SEMAPHORE[client.semaphore_status].text}`}>
                ● {client.open_issues > 0 ? `${client.open_issues} ajuste(s) pendente(s) para 2027` : 'Tudo pronto para a Reforma'}
              </div>
              {settings.showCsvDownload && <div className="mt-3 rounded-md bg-[var(--brand)] py-1.5 text-center text-[11px] font-semibold text-white">Baixar Planilha CSV</div>}
            </div>
            <p className="mt-4 text-xs text-slate-500">Sua marca em destaque. Rodapé discreto “Tecnologia por {props.appName}”.</p>
          </div>
        </div>
      )}

      <Modal open={waOpen} onClose={() => setWaOpen(false)} title={<span className="flex items-center gap-2 text-sm"><MessageCircle className="h-4 w-4 text-emerald-600" /> Mensagem Pronta para WhatsApp</span>} className="max-w-lg">
        <div className="space-y-4 p-6">
          <pre className="max-h-[50vh] overflow-auto rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 font-sans text-sm leading-relaxed whitespace-pre-wrap text-slate-700">{props.whatsappMessage}</pre>
          <div className="flex flex-wrap justify-end gap-2">
            <a href={`https://wa.me/?text=${encodeURIComponent(props.whatsappMessage)}`} target="_blank" rel="noreferrer" className={buttonClass('outline')}>
              Abrir no WhatsApp
            </a>
            <Button
              variant="whatsapp"
              onClick={async () => {
                toast((await copy(props.whatsappMessage)) ? 'Mensagem copiada para enviar no WhatsApp!' : 'Não foi possível copiar', 'ok');
                setWaOpen(false);
              }}
            >
              <Copy className="h-4 w-4" /> Copiar Mensagem
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Excluir cliente?">
        <div className="space-y-4 p-6">
          <p className="text-sm text-slate-600">
            Isso apaga <strong>{client.company_name}</strong>, todos os lotes auditados e desativa o link do portal. Não dá para desfazer.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>Cancelar</Button>
            <Button variant="danger" disabled={pending} onClick={() => start(() => deleteClientAction(client.id))}>
              <Trash2 className="h-4 w-4" /> Excluir
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
