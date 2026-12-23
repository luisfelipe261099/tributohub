'use server';
import { createClient } from '@supabase/supabase-js';

export type EstadoContato = { erro?: string; ok?: boolean } | undefined;

/** Guarda o contato do escritório que quer receber as alíquotas todo mês. Nunca recebe dados dos clientes dele. */
export async function registrarContato(_: EstadoContato, form: FormData): Promise<EstadoContato> {
  const t = (k: string, max = 160) => String(form.get(k) ?? '').trim().slice(0, max);
  // campo escondido: gente não preenche, robô preenche
  if (t('site')) return { ok: true };
  const clientes = Number(t('clientes', 6).replace(/\D/g, '')) || null;
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await supabase.rpc('submit_lead', {
    p_name: t('nome', 120),
    p_office_name: t('escritorio'),
    p_email: t('email', 200),
    p_whatsapp: t('zap', 30) || null,
    p_clients_count: clientes,
    p_diagnostic: { ferramenta: 'aliquota', clientes_na_tela: Number(t('na_tela', 5)) || 0, mes: t('mes', 7) },
    p_source: 'aliquota',
  });
  if (error) return { erro: error.message.length < 80 ? error.message : 'Não foi possível enviar agora. Tente de novo em um minuto.' };
  return { ok: true };
}
