'use server';
import { redirect } from 'next/navigation';
import { appUrl } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';

export type AuthState = { error?: string; info?: string } | undefined;

export async function login(_: AuthState, form: FormData): Promise<AuthState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(form.get('email') ?? '').trim(),
    password: String(form.get('password') ?? ''),
  });
  if (error) return { error: error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message };
  redirect('/dashboard');
}

export async function signup(_: AuthState, form: FormData): Promise<AuthState> {
  const officeName = String(form.get('office_name') ?? '').trim();
  const name = String(form.get('name') ?? '').trim();
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  if (officeName.length < 3) return { error: 'Informe o nome do escritório.' };
  if (password.length < 8) return { error: 'A senha precisa ter pelo menos 8 caracteres.' };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { office_name: officeName, name },
      emailRedirectTo: `${await appUrl()}/auth/callback`,
    },
  });
  if (error) return { error: error.message };
  if (!data.session) return { info: 'Conta criada! Confirme o e-mail que enviamos e depois faça login.' };
  redirect('/settings?bemvindo=1');
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
