'use server';
import { redirect } from 'next/navigation';
import { appUrl } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';

export type AuthState = { error?: string; info?: string } | undefined;

function translateAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (m.includes('email not confirmed')) return 'Seu e-mail ainda não foi confirmado. Fale com o suporte do TributoHub para liberar o acesso.';
  if (m.includes('already registered')) return 'Este e-mail já tem conta. Use a opção Entrar.';
  if (m.includes('rate limit')) return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.';
  if (m.includes('password')) return 'Senha fraca: use pelo menos 8 caracteres.';
  return 'Não foi possível concluir agora. Tente novamente em instantes.';
}

export async function login(_: AuthState, form: FormData): Promise<AuthState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(form.get('email') ?? '').trim(),
    password: String(form.get('password') ?? ''),
  });
  if (error) return { error: translateAuthError(error.message) };
  redirect('/dashboard');
}

export async function signup(_: AuthState, form: FormData): Promise<AuthState> {
  const officeName = String(form.get('office_name') ?? '').trim();
  const name = String(form.get('name') ?? '').trim();
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  const inviteToken = String(form.get('invite_token') ?? '').trim();
  if (!inviteToken && officeName.length < 3) return { error: 'Informe o nome do escritório.' };
  if (password.length < 8) return { error: 'A senha precisa ter pelo menos 8 caracteres.' };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: inviteToken ? { name, invite_token: inviteToken } : { office_name: officeName, name },
      emailRedirectTo: `${await appUrl()}/auth/callback`,
    },
  });
  if (error) return { error: translateAuthError(error.message) };
  if (!data.session) return { info: 'Conta criada! Confirme o e-mail que enviamos e depois faça login.' };
  redirect(inviteToken ? '/dashboard' : '/settings?bemvindo=1');
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
