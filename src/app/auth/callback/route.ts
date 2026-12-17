import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** Link de confirmação de e-mail do Supabase (fluxo PKCE): troca o code pela sessão. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const next = url.searchParams.get('next') ?? '/settings?bemvindo=1';
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(safeNext, url.origin));
  }
  return NextResponse.redirect(new URL('/login?erro=link-invalido', url.origin));
}
