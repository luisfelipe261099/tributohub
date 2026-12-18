import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

const RANGE: Record<string, number> = { 'Até 50': 30, '51 a 150': 100, '151 a 400': 250, 'Mais de 400': 500 };

/** Formulário da landing page (POST de formulário comum). Depois manda para o diagnóstico grátis. */
export async function POST(req: Request) {
  const back = new URL('/diagnostico', req.url);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.redirect(back, 303);
  }
  const get = (k: string) => String(form.get(k) ?? '').trim();
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await supabase.rpc('submit_lead', {
    p_name: get('nome'),
    p_office_name: get('escritorio'),
    p_email: get('email'),
    p_whatsapp: get('whatsapp') || null,
    p_clients_count: RANGE[get('clientes')] ?? null,
    p_diagnostic: {},
    p_source: 'landing',
  });
  back.searchParams.set('cadastro', error ? 'erro' : 'ok');
  if (!error) {
    back.searchParams.set('nome', get('nome').slice(0, 80));
    back.searchParams.set('escritorio', get('escritorio').slice(0, 120));
    back.searchParams.set('email', get('email').slice(0, 160));
  }
  return NextResponse.redirect(back, 303);
}
