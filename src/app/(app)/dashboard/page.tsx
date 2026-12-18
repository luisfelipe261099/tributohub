import { Building2, CalendarDays, CheckSquare, Clock, FileCheck2, HandCoins, ShieldAlert, TrendingUp, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import { formatBRL } from '@/lib/format';
import { getClients, getContext } from '@/lib/session';
import { DemoButton } from './demo-button';
import { ClientsTable } from './clients-table';

export default async function DashboardPage() {
  const { supabase, office, user } = await getContext();
  const clients = await getClients();
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const [{ data: batches }, { count: products }, { data: myTasks }] = await Promise.all([
    supabase.from('audit_batches').select('parsed_files, created_at').gte('created_at', since),
    supabase.from('client_product_findings').select('item_code', { count: 'exact', head: true }),
    supabase.from('tasks').select('id, title, due_date, client_id').eq('done', false).eq('assigned_to', user.id).order('due_date', { ascending: true, nullsFirst: false }).limit(6),
  ]);
  const fee = Number(office.consulting_fee);
  const hours = Math.round(((products ?? 0) * Number(office.minutes_per_product)) / 60);
  const consultable = clients.filter((c) => c.semaphore_status === 'vermelho' || c.semaphore_status === 'amarelo' || c.b2b_opportunity).length;
  const today = new Date().toISOString().slice(0, 10);
  const clientName = new Map(clients.map((c) => [c.id, c.company_name]));

  const audited = clients.filter((c) => c.last_audit_at).length;
  const red = clients.filter((c) => c.semaphore_status === 'vermelho');
  const criticalItems = clients.reduce((a, c) => a + c.critical_issues, 0);
  const opps = clients.filter((c) => c.b2b_opportunity).length;
  const xmlsWeek = (batches ?? []).reduce((a, b) => a + (b.parsed_files ?? 0), 0);

  const kpis = [
    { label: 'Clientes Auditados', value: `${audited}`, sub: `${clients.length} cadastrados · ${batches?.length ?? 0} lote(s) nesta semana`, subClass: 'text-emerald-600', icon: Building2, iconClass: 'text-slate-400' },
    { label: 'Clientes em Vermelho', value: `${red.length}`, valueClass: 'text-red-600', sub: `${criticalItems} produto(s) crítico(s) exigem ajuste`, icon: ShieldAlert, iconClass: 'text-red-500' },
    { label: 'Oportunidades B2B Simples', value: `${opps}`, sub: `Simples com mais de ${Number(office.b2b_threshold_percent)}% de vendas para PJ`, subClass: 'text-amber-600', icon: TrendingUp, iconClass: 'text-amber-500' },
    { label: 'XMLs Auditados (7 dias)', value: xmlsWeek.toLocaleString('pt-BR'), sub: 'Notas lidas pelo motor de auditoria', icon: FileCheck2, iconClass: 'text-emerald-500' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Carteira de Clientes — Transição 2027</h1>
          <p className="mt-1 text-sm text-slate-500">
            Priorize empresas com pendências críticas e identifique clientes do Simples Nacional com potencial consultivo B2B.
          </p>
        </div>
        <span className="self-start rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-500 sm:self-auto">
          IBS e CBS: cobrança a partir de 01/01/2027
        </span>
      </div>

      <div data-tour="kpis" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">{k.label}</span>
              <k.icon className={`h-4 w-4 ${k.iconClass}`} />
            </div>
            <p className={`mt-2 text-2xl font-bold ${k.valueClass ?? 'text-slate-900'}`}>{k.value}</p>
            <p className={`mt-1 text-xs font-medium ${k.subClass ?? 'text-slate-500'}`}>{k.sub}</p>
          </div>
        ))}
      </div>

      {clients.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-5 shadow-xs sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Seu retorno com a plataforma</p>
              <div className="mt-3 flex flex-wrap gap-x-8 gap-y-3">
                <div className="flex items-center gap-2.5">
                  <Clock className="h-5 w-5 text-[var(--brand)]" />
                  <div>
                    <p className="text-xl font-bold text-slate-900">{hours.toLocaleString('pt-BR')} h</p>
                    <p className="text-xs text-slate-500">de conferência manual poupadas ({(products ?? 0).toLocaleString('pt-BR')} produtos)</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <HandCoins className="h-5 w-5 text-emerald-600" />
                  <div>
                    <p className="text-xl font-bold text-emerald-700">{formatBRL(consultable * fee)}</p>
                    <p className="text-xs text-slate-500">em consultorias para oferecer ({consultable} cliente(s) × {formatBRL(fee)})</p>
                  </div>
                </div>
              </div>
            </div>
            <Link href="/settings#retorno" className="shrink-0 text-xs font-medium text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline">
              Ajustar premissas
            </Link>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <CheckSquare className="h-4 w-4" /> Minhas tarefas
            </p>
            {(myTasks ?? []).length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">Nada pendente com você. Crie tarefas na aba Tarefas de cada cliente.</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {(myTasks ?? []).map((t) => (
                  <li key={t.id}>
                    <Link href={`/clients/${t.client_id}?tab=tarefas`} className="block rounded-lg px-2 py-1.5 hover:bg-slate-50">
                      <p className="truncate text-sm text-slate-900">{t.title}</p>
                      <p className="flex items-center gap-2 text-[11px] text-slate-500">
                        <span className="truncate">{clientName.get(t.client_id)}</span>
                        {t.due_date && (
                          <span className={`inline-flex shrink-0 items-center gap-0.5 ${t.due_date < today ? 'font-medium text-red-600' : ''}`}>
                            <CalendarDays className="h-3 w-3" /> {t.due_date.split('-').reverse().slice(0, 2).join('/')}
                          </span>
                        )}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {clients.length === 0 ? (
        <div data-tour="clients" className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="font-semibold text-slate-900">Nenhum cliente cadastrado ainda</p>
          <p className="mt-1 text-sm text-slate-500">Cadastre a primeira empresa e envie o .zip de XMLs, ou veja a plataforma funcionando com dois clientes de exemplo.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link href="/clients/new" className={buttonClass('brand')}>
              <UserPlus className="h-4 w-4" /> Cadastrar cliente
            </Link>
            <DemoButton />
          </div>
        </div>
      ) : (
        <ClientsTable clients={clients} threshold={Number(office.b2b_threshold_percent)} meId={user.id} />
      )}
    </div>
  );
}
