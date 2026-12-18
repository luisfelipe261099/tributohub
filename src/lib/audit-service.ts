import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { summarize, type ItemStats } from '@/lib/fiscal/audit/score';
import { runAudit } from '@/lib/fiscal/engine';
import { parseProductCatalog } from '@/lib/fiscal/ingest/catalog';
import { collectXmlFiles } from '@/lib/fiscal/ingest/unzip';
import type { AuditCheck, TaxRule, TaxRegime } from '@/lib/fiscal/types';

export async function refreshClientSummary(supabase: SupabaseClient, clientId: string, threshold: number) {
  const { data: client, error: cErr } = await supabase.from('clients').select('tax_regime, office_id').eq('id', clientId).single();
  if (cErr) throw new Error(cErr.message);
  const { data: stats, error } = await supabase.rpc('client_item_stats', { p_client_id: clientId }).single<ItemStats>();
  if (error) throw new Error(error.message);
  const summary = summarize(stats, client.tax_regime as TaxRegime, threshold);
  const { error: uErr } = await supabase
    .from('clients')
    .update({ ...summary, last_audit_at: new Date().toISOString() })
    .eq('id', clientId);
  if (uErr) throw new Error(uErr.message);
  // Histórico diário para gráficos de evolução (portal e relatório mensal)
  await supabase.from('score_snapshots').upsert(
    {
      client_id: clientId,
      office_id: client.office_id,
      taken_on: new Date().toISOString().slice(0, 10),
      health_score: summary.health_score,
      semaphore_status: summary.semaphore_status,
      open_issues: summary.open_issues,
      critical_issues: summary.critical_issues,
      b2b_revenue_percent: summary.b2b_revenue_percent,
    },
    { onConflict: 'client_id,taken_on' },
  );
  return summary;
}

export async function processUpload(opts: {
  supabase: SupabaseClient;
  officeId: string;
  userId: string;
  threshold: number;
  clientId: string;
  files: { name: string; bytes: Uint8Array }[];
}) {
  const { supabase, officeId, clientId } = opts;
  const t0 = Date.now();

  const { data: client, error: cErr } = await supabase.from('clients').select('id, cnpj, tax_regime').eq('id', clientId).single();
  if (cErr || !client) throw new Error('Cliente não encontrado');

  const { xmls, errors } = collectXmlFiles(opts.files);
  let catalog: Map<string, string> | undefined;
  for (const f of opts.files.filter((f) => f.name.toLowerCase().endsWith('.csv'))) {
    const parsed = parseProductCatalog(new TextDecoder().decode(f.bytes));
    if (parsed.error) errors.push({ file: f.name, error: parsed.error });
    else catalog = new Map([...(catalog ?? []), ...parsed.catalog]);
  }
  if (xmls.length === 0) throw new Error(errors[0]?.error ?? 'Nenhum XML encontrado no envio');

  const { data: batch, error: bErr } = await supabase
    .from('audit_batches')
    .insert({ client_id: clientId, office_id: officeId, total_files: xmls.length, status: 'processing', created_by: opts.userId })
    .select('id')
    .single();
  if (bErr || !batch) throw new Error(bErr?.message ?? 'Falha ao criar lote');

  try {
    const [{ data: rules, error: rErr }, { data: checks, error: kErr }] = await Promise.all([
      supabase.from('tax_rules').select('id, office_id, code_type, ncm_prefix, expected_cclasstrib, rate_type, description, also_selective_tax').eq('active', true),
      supabase.from('audit_checks').select('code, severity, title, technical_msg, simple_msg').eq('active', true),
    ]);
    if (rErr || kErr) throw new Error((rErr ?? kErr)!.message);

    const result = runAudit(xmls, client.cnpj, (rules ?? []) as TaxRule[], (checks ?? []) as AuditCheck[], catalog);
    const fileErrors = [...errors, ...result.fileErrors];

    const rows = result.rows.map((r) => ({ ...r, batch_id: batch.id, client_id: clientId, office_id: officeId, fixed: false }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabase.from('audit_items').upsert(rows.slice(i, i + 500), { onConflict: 'client_id,xml_key,item_number' });
      if (error) throw new Error(error.message);
    }

    const summary = await refreshClientSummary(supabase, clientId, opts.threshold);
    const totalIssues = rows.filter((r) => r.severity !== 'ok').length;
    const criticalIssues = rows.filter((r) => r.severity === 'critico').length;

    await supabase
      .from('audit_batches')
      .update({
        parsed_files: result.parsedFiles,
        failed_files: result.failedFiles + errors.length,
        ignored_files: result.ignoredFiles,
        total_items: rows.length,
        total_issues: totalIssues,
        file_errors: fileErrors.slice(0, 200),
        status: 'done',
        finished_at: new Date().toISOString(),
      })
      .eq('id', batch.id);

    return {
      batchId: batch.id,
      totalFiles: xmls.length,
      parsedFiles: result.parsedFiles,
      failedFiles: result.failedFiles,
      ignoredFiles: result.ignoredFiles,
      totalItems: rows.length,
      totalIssues,
      criticalIssues,
      b2bOpportunity: summary.b2b_opportunity,
      healthScore: summary.health_score,
      semaphore: summary.semaphore_status,
      fileErrors,
      ms: Date.now() - t0,
    };
  } catch (e) {
    await supabase
      .from('audit_batches')
      .update({ status: 'error', error_message: (e as Error).message, finished_at: new Date().toISOString() })
      .eq('id', batch.id);
    throw e;
  }
}
