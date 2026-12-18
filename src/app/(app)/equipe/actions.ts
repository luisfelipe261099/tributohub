'use server';
import { revalidatePath } from 'next/cache';
import { appUrl, getContext, getProfile } from '@/lib/session';

async function requireManager() {
  const ctx = await getContext();
  const me = await getProfile();
  if (me.role !== 'owner' && me.role !== 'admin') throw new Error('Só o dono ou administradores gerenciam a equipe.');
  return ctx;
}

export async function createInvite(email: string, role: 'admin' | 'member') {
  const { supabase, office, user } = await requireManager();
  const clean = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) throw new Error('E-mail inválido');
  const { data: existing } = await supabase.from('users').select('id').eq('email', clean).maybeSingle();
  if (existing) throw new Error('Essa pessoa já está na equipe.');
  const { data, error } = await supabase
    .from('office_invites')
    .insert({ office_id: office.id, email: clean, role: role === 'admin' ? 'admin' : 'member', created_by: user.id })
    .select('token')
    .single();
  if (error) throw new Error(error.message);
  revalidatePath('/equipe');
  return `${await appUrl()}/signup?convite=${data.token}`;
}

export async function revokeInvite(id: string) {
  const { supabase } = await requireManager();
  const { error } = await supabase.from('office_invites').delete().eq('id', id);
  if (error) throw new Error(error.message);
  revalidatePath('/equipe');
}

export async function removeMember(id: string) {
  const { supabase } = await requireManager();
  const { error, count } = await supabase.from('users').delete({ count: 'exact' }).eq('id', id);
  if (error) throw new Error(error.message);
  if (!count) throw new Error('Não é possível remover essa pessoa.');
  revalidatePath('/', 'layout');
}
