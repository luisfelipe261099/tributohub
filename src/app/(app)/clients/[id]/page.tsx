import { notFound } from 'next/navigation';
import { buildWhatsappMessage, type ProductFinding } from '@/lib/fiscal/output/outputs';
import { appName, appUrl, getContext, type ClientRow } from '@/lib/session';
import { ClientView } from './client-view';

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
      initialTab={tab === 'radar' || tab === 'portal' ? tab : 'diagnostico'}
      isNew={novo === '1'}
    />
  );
}
