'use server';
import { revalidatePath } from 'next/cache';
import { getContext } from '@/lib/session';

export type SettingsState = { ok?: string; error?: string } | undefined;

const MAX_LOGO = 1024 * 1024;
const LOGO_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg' };

export async function saveBranding(_: SettingsState, form: FormData): Promise<SettingsState> {
  const { supabase, office } = await getContext();
  const name = String(form.get('name') ?? '').trim();
  const color = String(form.get('primary_color') ?? '').trim();
  const whatsapp = String(form.get('whatsapp') ?? '').trim();
  const threshold = Number(String(form.get('b2b_threshold_percent') ?? '40').replace(',', '.'));
  if (name.length < 3) return { error: 'Informe o nome do escritório.' };
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) return { error: 'Cor inválida (use o formato #RRGGBB).' };
  if (!(threshold >= 0 && threshold <= 100)) return { error: 'O limite B2B deve ficar entre 0 e 100.' };
  const fee = Number(String(form.get('consulting_fee') ?? office.consulting_fee).replace(',', '.'));
  const minutes = Number(form.get('minutes_per_product') ?? office.minutes_per_product);
  if (!(fee >= 0 && fee <= 10_000_000)) return { error: 'Valor da consultoria inválido.' };
  if (!(Number.isInteger(minutes) && minutes >= 0 && minutes <= 240)) return { error: 'Minutos por produto: use um número de 0 a 240.' };

  const update: Record<string, unknown> = {
    name,
    primary_color: color,
    whatsapp: whatsapp || null,
    b2b_threshold_percent: threshold,
    consulting_fee: fee,
    minutes_per_product: minutes,
  };

  const logo = form.get('logo');
  if (logo instanceof File && logo.size > 0) {
    const ext = LOGO_TYPES[logo.type];
    if (!ext) return { error: 'Logo precisa ser PNG, JPG, WEBP ou SVG.' };
    if (logo.size > MAX_LOGO) return { error: 'Logo maior que 1 MB.' };
    const path = `${office.id}/logo-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('office-logos').upload(path, logo, { contentType: logo.type, upsert: true });
    if (error) return { error: `Falha ao enviar logo: ${error.message}` };
    update.logo_url = supabase.storage.from('office-logos').getPublicUrl(path).data.publicUrl;
  }
  if (form.get('remove_logo') === '1') update.logo_url = null;

  const { error } = await supabase.from('offices').update(update).eq('id', office.id);
  if (error) return { error: error.message };
  revalidatePath('/', 'layout');
  return { ok: 'Identidade White-Label salva e aplicada ao Portal e ao PDF!' };
}
