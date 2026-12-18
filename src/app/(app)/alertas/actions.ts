'use server';
import { revalidatePath } from 'next/cache';
import { getContext } from '@/lib/session';

export async function markAllRead() {
  const { supabase } = await getContext();
  const { error } = await supabase.from('alerts').update({ read_at: new Date().toISOString() }).is('read_at', null);
  if (error) throw new Error(error.message);
  revalidatePath('/', 'layout');
}
