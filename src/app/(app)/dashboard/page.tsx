import { Building2, FileCheck2, ShieldAlert, TrendingUp, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import { OnboardingChecklist } from '@/components/app/onboarding';
import { getClients, getContext, getOnboarding } from '@/lib/session';
import { ClientsTable } from './clients-table';

export default async function DashboardPage() {
  const { supabase, office } = await getContext();
  const clients = await getClients();
  const onboarding = await getOnboarding();
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const { data: batches } = await supabase.from('audit_batches').select('parsed_files, created_at').gte('created_at', since);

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

      {!onboarding.completed && <OnboardingChecklist steps={onboarding.steps} doneCount={onboarding.doneCount} compact />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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

      {clients.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="font-semibold text-slate-900">Nenhum cliente cadastrado ainda</p>
          <p className="mt-1 text-sm text-slate-500">Cadastre a primeira empresa e envie o .zip de XMLs para gerar o diagnóstico.</p>
          <Link href="/clients/new" className={buttonClass('brand', 'md', 'mt-4')}>
            <UserPlus className="h-4 w-4" /> Cadastrar cliente
          </Link>
        </div>
      ) : (
        <ClientsTable clients={clients} threshold={Number(office.b2b_threshold_percent)} />
      )}
    </div>
  );
}
