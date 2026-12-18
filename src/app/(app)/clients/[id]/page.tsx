import { notFound } from 'next/navigation';
import { buildWhatsappMessage, type ProductFinding } from '@/lib/fiscal/output/outputs';
import { appName, appUrl, getContext, getMembers, memberLabel, type ClientRow } from '@/lib/session';
import { loadSimulation, loadSuppliers } from '@/lib/sim-data';
import type { TaskRow } from './tasks-tab';
import { ClientView } from './client-view';

const TABS = ['diagnostico', 'simulacao', 'fornecedores', 'radar', 'portal', 'tarefas'] as const;
type Tab = (typeof TABS)[number];

export default async function ClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; novo?: string }>;
}) {
  const { id } = await params;
  const { tab, novo } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { supabase, office } = await getContext();

  const [{ data: client }, { data: findings }, { data: batches }] = await Promise.all([
    supabase.from('clients').select('*').eq('id', id).maybeSingle<ClientRow>(),
    supabase.from('client_product_findings').select('*').eq('client_id', id).order('total_value', { ascending: false }),
    supabase.from('audit_batches').select('id, created_at, status, total_files, parsed_files, failed_files, ignored_files, total_items, total_issues, error_message').eq('client_id', id).order('created_at', { ascending: false }).limit(5),
  ]);
  if (!client) notFound();

  const sim = await loadSimulation(supabase, client);
  const [suppliers, members, { data: tasks }] = await Promise.all([
    loadSuppliers(supabase, client.id, sim.premises),
    getMembers(),
    supabase.from('tasks').select('id, title, assigned_to, due_date, done').eq('client_id', id).order('created_at', { ascending: false }),
  ]);

  const rows = ((findings ?? []) as (ProductFinding & { fixed: boolean })[]).sort((a, b) => {
    const r = { critico: 0, atencao: 1, ok: 2 } as const;
    return Number(a.fixed) - Number(b.fixed) || r[a.severity] - r[b.severity] || Number(b.total_value) - Number(a.total_value);
  });
  const portalUrl = `${await appUrl()}/portal/${client.portal_token}`;
  const whatsapp = buildWhatsappMessage({
    officeName: office.name,
    companyName: client.company_name,
    portalUrl,
    findings: rows.filter((r) => !r.fixed),
  });

  return (
    <ClientView
      client={client}
      office={office}
      findings={rows}
      batches={batches ?? []}
      portalUrl={portalUrl}
      whatsappMessage={whatsapp}
      appName={appName()}
      initialTab={TABS.includes(tab as Tab) ? (tab as Tab) : 'diagnostico'}
      sim={{ clientId: client.id, regime: client.tax_regime, ...sim }}
      suppliers={{ ...suppliers, annualized: suppliers.factor > 1 }}
      tasks={(tasks ?? []) as TaskRow[]}
      members={members.map((m) => ({ id: m.id, label: memberLabel(m) }))}
      isNew={novo === '1'}
    />
  );
}
