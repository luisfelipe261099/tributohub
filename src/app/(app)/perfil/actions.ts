'use server';
import { revalidatePath } from 'next/cache';
import { getContext } from '@/lib/session';

export type ProfileState = { ok?: string; error?: string } | undefined;

export async function saveName(_: ProfileState, form: FormData): Promise<ProfileState> {
  const { supabase, user } = await getContext();
  const name = String(form.get('name') ?? '').trim().slice(0, 120);
  if (name.length < 2) return { error: 'Informe seu nome.' };
  const { data, error } = await supabase.from('users').update({ name }).eq('id', user.id).select('id');
  if (error || !data?.length) return { error: 'Não foi possível salvar o nome agora.' };
  revalidatePath('/', 'layout');
  return { ok: 'Nome atualizado.' };
}

export async function changePassword(_: ProfileState, form: FormData): Promise<ProfileState> {
  const { supabase, user } = await getContext();
  const current = String(form.get('current') ?? '');
  const next = String(form.get('password') ?? '');
  const confirm = String(form.get('confirm') ?? '');
  if (next.length < 8) return { error: 'A nova senha precisa ter pelo menos 8 caracteres.' };
  if (next !== confirm) return { error: 'A confirmação não bate com a nova senha.' };
  if (next === current) return { error: 'A nova senha precisa ser diferente da atual.' };
  // Confere a senha atual antes de trocar
  const { error: signErr } = await supabase.auth.signInWithPassword({ email: user.email ?? '', password: current });
  if (signErr) return { error: 'Senha atual incorreta.' };
  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) return { error: 'Não foi possível trocar a senha agora. Tente novamente.' };
  return { ok: 'Senha alterada com sucesso.' };
}

export async function setOnboardingCompleted(done: boolean) {
  const { supabase, user } = await getContext();
  await supabase.from('users').update({ onboarding_completed_at: done ? new Date().toISOString() : null }).eq('id', user.id);
  revalidatePath('/', 'layout');
}
