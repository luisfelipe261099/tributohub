import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { revalidate, summarizeChanges, type StoredItem } from '@/lib/fiscal/audit/reaudit';
import type { AuditCheck, TaxRule } from '@/lib/fiscal/types';
import { refreshClientSummary } from '@/lib/audit-service';

const ITEM_COLS =
  'id, client_id, doc_type, item_code, description, ncm, nbs, cfop, total_value, found_cst, found_cclasstrib, suggested_cclasstrib, rule_id, severity, check_codes';

/**
 * Revalida todos os itens do escritório com as regras atuais.
 * Cria um alerta por cliente afetado e atualiza score/semáforo.
 */
export async function reauditOffice(
  supabase: SupabaseClient,
  office: { id: string; b2b_threshold_percent: number },
  reason: string,
) {
  const [{ data: rules, error: rErr }, { data: checks, error: kErr }] = await Promise.all([
    supabase.from('tax_rules').select('id, office_id, code_type, ncm_prefix, expected_cclasstrib, rate_type, description, also_selective_tax').eq('active', true),
    supabase.from('audit_checks').select('code, severity, title, technical_msg, simple_msg').eq('active', true),
  ]);
  if (rErr || kErr) throw new Error((rErr ?? kErr)!.message);

  const items: StoredItem[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('audit_items').select(ITEM_COLS).order('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    items.push(...((data ?? []) as StoredItem[]));
    if (!data || data.length < 1000) break;
  }

  const changes = revalidate(items, (rules ?? []) as TaxRule[], (checks ?? []) as AuditCheck[]);

  // Agrupa itens com o mesmo resultado para atualizar em lote
  const groups = new Map<string, { ids: string[]; patch: Record<string, unknown> }>();
  for (const c of changes) {
    const patch = {
      severity: c.finding.severity,
      check_codes: c.finding.checkCodes,
      suggested_cclasstrib: c.finding.suggestedCClassTrib,
      rule_id: c.finding.ruleId,
      issue_message: c.finding.issueMessage,
      simple_message: c.finding.simpleMessage,
    };
    const k = JSON.stringify(patch);
    const g = groups.get(k) ?? { ids: [] as string[], patch };
    g.ids.push(c.id);
    groups.set(k, g);
  }
  for (const g of groups.values()) {
    for (let i = 0; i < g.ids.length; i += 200) {
      const { error } = await supabase.from('audit_items').update(g.patch).in('id', g.ids.slice(i, i + 200));
      if (error) throw new Error(error.message);
    }
  }

  const byClient = summarizeChanges(changes);
  if (byClient.size) {
    const { data: clients } = await supabase.from('clients').select('id, company_name').in('id', [...byClient.keys()]);
    const names = new Map((clients ?? []).map((c) => [c.id as string, c.company_name as string]));
    const alerts: { office_id: string; client_id: string; kind: string; title: string; body: string }[] = [];
    for (const [clientId, s] of byClient) {
      await refreshClientSummary(supabase, clientId, office.b2b_threshold_percent);
      const parts: string[] = [];
      if (s.worse) parts.push(`${s.worse} ${s.worse === 1 ? 'item passou' : 'itens passaram'} a ter pendência`);
      if (s.better) parts.push(`${s.better} ${s.better === 1 ? 'item foi regularizado' : 'itens foram regularizados'}`);
      if (!parts.length) parts.push(`${s.changed} ${s.changed === 1 ? 'item teve' : 'itens tiveram'} a sugestão atualizada`);
      alerts.push({
        office_id: office.id,
        client_id: clientId,
        kind: 'rule_change',
        title: `${names.get(clientId) ?? 'Cliente'}: diagnóstico atualizado`,
        body: `${reason}. ${parts.join(' e ')}.`,
      });
    }
    await supabase.from('alerts').insert(alerts);
  }
  await supabase.from('offices').update({ rules_checked_at: new Date().toISOString() }).eq('id', office.id);
  return { checked: items.length, changed: changes.length, clients: byClient.size };
}

/** Se alguma regra (global ou do escritório) mudou depois da última checagem, reaudita. */
export async function reauditIfRulesChanged(
  supabase: SupabaseClient,
  office: { id: string; b2b_threshold_percent: number; rules_checked_at?: string | null },
) {
  const { data } = await supabase.from('tax_rules').select('updated_at').order('updated_at', { ascending: false }).limit(1).maybeSingle();
  if (!data?.updated_at || !office.rules_checked_at) return null;
  if (Date.parse(data.updated_at) <= Date.parse(office.rules_checked_at)) return null;
  return reauditOffice(supabase, office, 'As regras de classificação da Reforma foram atualizadas');
}
