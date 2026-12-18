'use server';
import { createClient } from '@supabase/supabase-js';

export type LeadState = { error?: string; ok?: boolean; prefill?: { nome: string; escritorio: string; email: string } } | undefined;

export async function submitLead(_: LeadState, form: FormData): Promise<LeadState> {
  const name = String(form.get('name') ?? '').trim();
  const office = String(form.get('office_name') ?? '').trim();
  const email = String(form.get('email') ?? '').trim();
  const whatsapp = String(form.get('whatsapp') ?? '').trim();
  const clients = Number(form.get('clients_count') ?? '') || null;
  let diagnostic: Record<string, unknown> = {};
  try {
    const d = JSON.parse(String(form.get('diagnostic') ?? '{}'));
    // guardamos só o resumo, nunca as notas
    diagnostic = { score: d.score, semaphore: d.semaphore, items: d.items, productsWithIssues: d.productsWithIssues, criticalProducts: d.criticalProducts, b2bPercent: d.b2bPercent, files: d.files?.parsed };
  } catch {}
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await supabase.rpc('submit_lead', {
    p_name: name,
    p_office_name: office,
    p_email: email,
    p_whatsapp: whatsapp || null,
    p_clients_count: clients,
    p_diagnostic: diagnostic,
    p_source: 'diagnostico',
  });
  if (error) return { error: error.message.length < 80 ? error.message : 'Não foi possível enviar agora.' };
  return { ok: true, prefill: { nome: name, escritorio: office, email } };
}
