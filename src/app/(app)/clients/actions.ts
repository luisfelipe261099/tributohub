'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isValidCnpj } from '@/lib/format';
import { getContext } from '@/lib/session';

export type FormState = { error?: string } | undefined;

const REGIMES = ['simples_nacional', 'lucro_presumido', 'lucro_real', 'mei'];

export async function createClientAction(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, office } = await getContext();
  const cnpj = String(form.get('cnpj') ?? '').replace(/\D/g, '');
  const name = String(form.get('company_name') ?? '').trim();
  const regime = String(form.get('tax_regime') ?? '');
  if (!isValidCnpj(cnpj)) return { error: 'CNPJ inválido (confira os dígitos).' };
  if (name.length < 2) return { error: 'Informe a razão social.' };
  if (!REGIMES.includes(regime)) return { error: 'Escolha o regime tributário.' };

  const { data, error } = await supabase
    .from('clients')
    .insert({ office_id: office.id, cnpj, company_name: name, tax_regime: regime })
    .select('id')
    .single();
  if (error) return { error: error.code === '23505' ? 'Este CNPJ já está cadastrado no escritório.' : error.message };
  revalidatePath('/', 'layout');
  redirect(`/clients/${data.id}?novo=1`);
}

export async function updatePortalSettings(clientId: string, settings: Record<string, boolean>) {
  const { supabase } = await getContext();
  const clean = {
    showCsvDownload: Boolean(settings.showCsvDownload),
    showTechnicalCodes: Boolean(settings.showTechnicalCodes),
    showValues: Boolean(settings.showValues),
  };
  const { error } = await supabase.from('clients').update({ portal_settings: clean }).eq('id', clientId);
  if (error) throw new Error(error.message);
  revalidatePath(`/clients/${clientId}`);
}

export async function regeneratePortalToken(clientId: string) {
  const { supabase } = await getContext();
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const token = Buffer.from(bytes).toString('hex');
  const { error } = await supabase.from('clients').update({ portal_token: token }).eq('id', clientId);
  if (error) throw new Error(error.message);
  revalidatePath(`/clients/${clientId}`);
  return token;
}

export async function deleteClientAction(clientId: string) {
  const { supabase } = await getContext();
  const { error } = await supabase.from('clients').delete().eq('id', clientId);
  if (error) throw new Error(error.message);
  revalidatePath('/', 'layout');
  redirect('/dashboard');
}

export async function setItemsFixed(clientId: string, itemCode: string, ncm: string, fixed: boolean) {
  const { supabase, office } = await getContext();
  let q = supabase.from('audit_items').update({ fixed }).eq('client_id', clientId).eq('item_code', itemCode);
  q = ncm ? q.eq('ncm', ncm) : q;
  const { error } = await q;
  if (error) throw new Error(error.message);
  const { refreshClientSummary } = await import('@/lib/audit-service');
  await refreshClientSummary(supabase, clientId, Number(office.b2b_threshold_percent));
  revalidatePath('/', 'layout');
}

// ---------------------------------------------------------------------------
// Simulador
// ---------------------------------------------------------------------------
export async function saveSimSettings(clientId: string, premises: Record<string, unknown> | null) {
  const { supabase } = await getContext();
  const { data: client } = await supabase.from('clients').select('tax_regime').eq('id', clientId).single();
  if (!client) throw new Error('Cliente não encontrado');
  const { mergePremises } = await import('@/lib/fiscal/simulate');
  // Valida tudo antes de gravar; null = voltar a usar só os dados dos XMLs
  const clean = premises ? mergePremises(client.tax_regime, {}, premises) : {};
  const { error } = await supabase.from('clients').update({ sim_settings: clean }).eq('id', clientId);
  if (error) throw new Error(error.message);
  revalidatePath(`/clients/${clientId}`);
}

// ---------------------------------------------------------------------------
// Responsável e tarefas
// ---------------------------------------------------------------------------
export async function setAssignee(clientId: string, userId: string | null) {
  const { supabase } = await getContext();
  const { error } = await supabase.from('clients').update({ assigned_to: userId || null }).eq('id', clientId);
  if (error) throw new Error(error.message);
  revalidatePath('/', 'layout');
}

export async function addTask(clientId: string, title: string, assignedTo: string | null, dueDate: string | null) {
  const { supabase, office, user } = await getContext();
  const t = title.trim().slice(0, 200);
  if (!t) throw new Error('Escreva a tarefa');
  const due = dueDate && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : null;
  const { error } = await supabase
    .from('tasks')
    .insert({ office_id: office.id, client_id: clientId, title: t, assigned_to: assignedTo || null, due_date: due, created_by: user.id });
  if (error) throw new Error(error.message);
  revalidatePath('/', 'layout');
}

export async function toggleTask(taskId: string, done: boolean) {
  const { supabase } = await getContext();
  const { error } = await supabase.from('tasks').update({ done }).eq('id', taskId);
  if (error) throw new Error(error.message);
  revalidatePath('/', 'layout');
}

export async function deleteTask(taskId: string) {
  const { supabase } = await getContext();
  const { error } = await supabase.from('tasks').delete().eq('id', taskId);
  if (error) throw new Error(error.message);
  revalidatePath('/', 'layout');
}
