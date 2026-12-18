'use server';
import { revalidatePath } from 'next/cache';
import { getContext } from '@/lib/session';
import { reauditOffice } from '@/lib/reaudit-service';

const RATE_TYPES = ['integral', 'aliquota_zero', 'reducao_60', 'reducao_30', 'isencao', 'monofasica'];

export type RuleState = { error?: string; ok?: string } | undefined;

async function rerun(reason: string) {
  const { supabase, office } = await getContext();
  const r = await reauditOffice(supabase, office, reason);
  revalidatePath('/', 'layout');
  return r;
}

export async function createRule(_: RuleState, form: FormData): Promise<RuleState> {
  const { supabase, office } = await getContext();
  const codeType = form.get('code_type') === 'NBS' ? 'NBS' : 'NCM';
  const prefix = String(form.get('prefix') ?? '').replace(/\D/g, '');
  const cClass = String(form.get('cclasstrib') ?? '').replace(/\D/g, '');
  const rateType = String(form.get('rate_type') ?? '');
  const description = String(form.get('description') ?? '').trim();
  if (prefix.length < 2 || prefix.length > 9) return { error: `Informe de 2 a 9 dígitos do ${codeType}.` };
  if (!/^\d{6}$/.test(cClass)) return { error: 'O cClassTrib tem 6 dígitos.' };
  if (!RATE_TYPES.includes(rateType)) return { error: 'Escolha o tipo de alíquota.' };
  if (description.length < 3) return { error: 'Descreva a regra (ex.: "Pão francês da padaria").' };

  const { error } = await supabase.from('tax_rules').insert({
    office_id: office.id,
    code_type: codeType,
    ncm_prefix: prefix,
    expected_cclasstrib: cClass,
    rate_type: rateType,
    description: description.slice(0, 200),
    legal_basis: String(form.get('legal_basis') ?? '').trim().slice(0, 200) || null,
  });
  if (error) return { error: error.message };
  const r = await rerun(`Nova regra do escritório: ${codeType} ${prefix} → ${cClass}`);
  return { ok: r.changed ? `Regra criada. ${r.changed} item(ns) reavaliado(s) em ${r.clients} cliente(s).` : 'Regra criada. Nenhum item atual foi afetado.' };
}

export async function toggleRule(id: string, active: boolean) {
  const { supabase } = await getContext();
  const { data, error } = await supabase.from('tax_rules').update({ active }).eq('id', id).select('code_type, ncm_prefix').single();
  if (error) throw new Error(error.message);
  return rerun(`Regra ${data.code_type} ${data.ncm_prefix} ${active ? 'reativada' : 'desativada'}`);
}

export async function deleteRule(id: string) {
  const { supabase } = await getContext();
  const { data, error } = await supabase.from('tax_rules').delete().eq('id', id).select('code_type, ncm_prefix').single();
  if (error) throw new Error(error.message);
  return rerun(`Regra ${data.code_type} ${data.ncm_prefix} removida`);
}

export async function reauditNow() {
  return rerun('Reauditoria pedida pelo escritório');
}
