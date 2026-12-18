import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export interface Office {
  id: string;
  name: string;
  logo_url: string | null;
  primary_color: string;
  whatsapp: string | null;
  plan_status: string;
  b2b_threshold_percent: number;
  consulting_fee: number;
  minutes_per_product: number;
  rules_checked_at: string | null;
}

export interface ClientRow {
  id: string;
  office_id: string;
  cnpj: string;
  company_name: string;
  tax_regime: 'simples_nacional' | 'lucro_presumido' | 'lucro_real' | 'mei';
  health_score: number | null;
  semaphore_status: 'verde' | 'amarelo' | 'vermelho' | 'sem_dados';
  b2b_revenue_percent: number | null;
  total_revenue: number;
  open_issues: number;
  critical_issues: number;
  b2b_opportunity: boolean;
  portal_token: string;
  portal_settings: { showCsvDownload: boolean; showTechnicalCodes: boolean; showValues: boolean };
  last_audit_at: string | null;
  created_at: string;
  sim_settings: Record<string, unknown>;
  assigned_to: string | null;
}

/** Sessão + escritório do usuário logado (memoizado por request). */
export const getContext = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: office } = await supabase.from('offices').select('*').single<Office>();
  if (!office) redirect('/login?erro=sem-escritorio');
  return { supabase, user, office };
});

export const getClients = cache(async () => {
  const { supabase } = await getContext();
  const { data } = await supabase.from('clients').select('*').returns<ClientRow[]>();
  const rank = { vermelho: 0, amarelo: 1, sem_dados: 2, verde: 3 } as const;
  return (data ?? []).sort(
    (a, b) =>
      rank[a.semaphore_status] - rank[b.semaphore_status] ||
      (a.health_score ?? 101) - (b.health_score ?? 101) ||
      a.company_name.localeCompare(b.company_name),
  );
});

/** URL pública do app: NEXT_PUBLIC_APP_URL se definida, senão o domínio pelo qual o usuário acessou. */
export async function appUrl() {
  const fixed = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (fixed) return fixed.replace(/\/$/, '');
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

export function appName() {
  return process.env.NEXT_PUBLIC_APP_NAME ?? 'TributoHub';
}

export interface Profile {
  id: string;
  email: string;
  name: string | null;
  role: 'owner' | 'admin' | 'member';
  created_at: string;
}

export const getProfile = cache(async () => {
  const { supabase, user } = await getContext();
  const { data } = await supabase.from('users').select('*').eq('id', user.id).maybeSingle<Profile>();
  return data ?? { id: user.id, email: user.email ?? '', name: null, role: 'owner' as const, created_at: user.created_at };
});

export interface Member {
  id: string;
  name: string | null;
  email: string;
  role: 'owner' | 'admin' | 'member';
}

export const getMembers = cache(async () => {
  const { supabase } = await getContext();
  const { data } = await supabase.from('users').select('id, name, email, role').order('created_at');
  return (data ?? []) as Member[];
});

export function memberLabel(m: Pick<Member, 'name' | 'email'>) {
  return m.name?.trim() || m.email.split('@')[0]!;
}
