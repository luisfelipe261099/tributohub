import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  analyzeSuppliers, annualizeFactor, mergePremises, mixKey, simulate,
  type RateMix, type SimPremises, type SupplierInput,
} from '@/lib/fiscal/simulate';
import type { TaxRegime } from '@/lib/fiscal/types';

interface SimBase {
  revenue: number;
  revenue_b2b: number;
  purchases: number;
  min_date: string | null;
  max_date: string | null;
  purchases_min_date: string | null;
  purchases_max_date: string | null;
  mix: Record<string, number>;
}

export interface SimulationData {
  premises: SimPremises;
  derived: Partial<SimPremises>;
  /** fator usado para levar os XMLs a 12 meses */
  factor: number;
  periodLabel: string;
  hasData: boolean;
  saved: boolean;
}

/** Monta as premissas: dados dos XMLs + o que o escritório já salvou. */
export async function loadSimulation(
  supabase: SupabaseClient,
  client: { id: string; tax_regime: TaxRegime; sim_settings?: unknown },
): Promise<SimulationData> {
  const sales = () => supabase.from('audit_items').select('id', { count: 'exact', head: true }).eq('client_id', client.id).eq('direction', 'saida');
  const [{ data }, { count: services }, { count: goods }] = await Promise.all([
    supabase.rpc('client_sim_base', { p_client_id: client.id }),
    sales().eq('doc_type', 'NFSE'),
    sales().neq('doc_type', 'NFSE'),
  ]);
  const base = (data ?? {}) as Partial<SimBase>;
  const revenue = Number(base.revenue ?? 0);
  const factor = annualizeFactor(base.min_date ?? null, base.max_date ?? null);

  const mix: RateMix = { integral: 0, reducao_60: 0, reducao_30: 0, zero: 0 };
  for (const [k, v] of Object.entries(base.mix ?? {})) mix[mixKey(k)] += Number(v) || 0;
  const mixSum = mix.integral + mix.reducao_60 + mix.reducao_30 + mix.zero;

  // Só NFS-e nas vendas → serviços (Anexo III); senão comércio (Anexo I). O escritório ajusta na tela.
  const derived: Partial<SimPremises> = { anexo: (services ?? 0) > (goods ?? 0) ? 'III' : 'I' };
  if (revenue > 0) {
    derived.annualRevenue = Math.round(revenue * factor);
    derived.b2bShare = Math.round((Number(base.revenue_b2b ?? 0) / revenue) * 1000) / 1000;
  }
  if (mixSum > 0) {
    derived.mix = {
      integral: Math.round((mix.integral / mixSum) * 1000) / 1000,
      reducao_60: Math.round((mix.reducao_60 / mixSum) * 1000) / 1000,
      reducao_30: Math.round((mix.reducao_30 / mixSum) * 1000) / 1000,
      zero: Math.round((mix.zero / mixSum) * 1000) / 1000,
    };
  }
  const purchases = Number(base.purchases ?? 0);
  if (purchases > 0 && revenue > 0) {
    const pf = annualizeFactor(base.purchases_min_date ?? null, base.purchases_max_date ?? null);
    derived.purchasesShare = Math.min(0.8, Math.round(((purchases * pf) / (revenue * factor)) * 1000) / 1000);
  }

  const saved = client.sim_settings && typeof client.sim_settings === 'object' && Object.keys(client.sim_settings).length > 0;
  const premises = mergePremises(client.tax_regime, derived, client.sim_settings);
  const months = Math.round(12 / factor);
  const periodLabel =
    revenue > 0 ? `${months <= 1 ? '1 mês' : `${months} meses`} de notas (${base.min_date?.split('-').reverse().join('/')} a ${base.max_date?.split('-').reverse().join('/')})` : 'sem notas de venda';
  return { premises, derived, factor, periodLabel, hasData: revenue > 0, saved: Boolean(saved) };
}

export async function loadSuppliers(supabase: SupabaseClient, clientId: string, premises: SimPremises) {
  const { data: base } = await supabase.rpc('client_sim_base', { p_client_id: clientId });
  const b = (base ?? {}) as Partial<SimBase>;
  const factor = annualizeFactor(b.purchases_min_date ?? null, b.purchases_max_date ?? null);
  const { data } = await supabase.rpc('client_suppliers', { p_client_id: clientId });
  const list: SupplierInput[] = ((data ?? []) as { cnpj: string; name: string | null; crt: string | null; purchases: number }[]).map((s) => ({
    cnpj: s.cnpj,
    name: s.name,
    crt: s.crt,
    purchases: Number(s.purchases) || 0,
  }));
  return { ...analyzeSuppliers(list, premises, factor), factor };
}

export { simulate };
