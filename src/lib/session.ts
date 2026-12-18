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
  onboarding_completed_at?: string | null;
}

export const getProfile = cache(async () => {
  const { supabase, user } = await getContext();
  // select * para tolerar bancos ainda sem a coluna onboarding_completed_at
  const { data } = await supabase.from('users').select('*').eq('id', user.id).maybeSingle<Profile>();
  return data ?? { id: user.id, email: user.email ?? '', name: null, role: 'owner' as const, created_at: user.created_at };
});

export interface OnboardingStep {
  id: 'marca' | 'cliente' | 'upload' | 'portal';
  title: string;
  description: string;
  done: boolean;
  href?: string;
  action?: 'upload';
  cta: string;
}

/** Checklist de primeiro acesso, calculado pelos dados reais do escritório. */
export const getOnboarding = cache(async () => {
  const { supabase, office } = await getContext();
  const profile = await getProfile();
  const clients = await getClients();
  const { data: batch } = await supabase.from('audit_batches').select('id').eq('status', 'done').limit(1);
  const firstAudited = clients.find((c) => c.last_audit_at);
  const branded = Boolean(office.logo_url || office.whatsapp || office.primary_color.toUpperCase() !== '#4F46E5');
  const steps: OnboardingStep[] = [
    {
      id: 'marca', title: 'Coloque a marca do escritório',
      description: 'Logo, cor e WhatsApp aparecem no portal do cliente e no PDF de diagnóstico.',
      done: branded, href: '/settings', cta: 'Abrir White-Label',
    },
    {
      id: 'cliente', title: 'Cadastre o primeiro cliente',
      description: 'CNPJ, razão social e regime tributário. Leva menos de um minuto.',
      done: clients.length > 0, href: '/clients/new', cta: 'Cadastrar cliente',
    },
    {
      id: 'upload', title: 'Envie os XMLs do cliente',
      description: 'Arraste o .zip com as NF-e/NFS-e do mês. Não tem um à mão? Use o .zip de demonstração.',
      done: (batch ?? []).length > 0, action: 'upload', cta: 'Enviar XMLs',
    },
    {
      id: 'portal', title: 'Mande o resultado para o cliente',
      description: 'No diagnóstico, baixe a planilha De-Para, copie a mensagem de WhatsApp e envie o link do portal.',
      done: Boolean(profile.onboarding_completed_at),
      href: firstAudited ? `/clients/${firstAudited.id}?tab=portal` : undefined,
      cta: 'Abrir diagnóstico',
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  return {
    steps,
    doneCount,
    completed: Boolean(profile.onboarding_completed_at),
    firstAccess: !profile.onboarding_completed_at && clients.length === 0,
  };
});
