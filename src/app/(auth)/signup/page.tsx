import { appName } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { AuthForm } from '../auth-form';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  let invite: { token: string; office_name: string; email: string } | null = null;
  let notice: string | undefined;
  if (sp.convite && /^[0-9a-f]{32,128}$/i.test(sp.convite)) {
    const supabase = await createClient();
    const { data } = await supabase.rpc('invite_info', { p_token: sp.convite });
    if (data) invite = { token: sp.convite, office_name: data.office_name, email: data.email };
    else notice = 'Este convite expirou ou já foi usado. Peça um novo link a quem te convidou.';
  }
  const clip = (v?: string) => (v ? v.slice(0, 160) : undefined);
  return (
    <AuthForm
      mode="signup"
      appName={appName()}
      invite={invite}
      notice={notice}
      prefill={{ office_name: clip(sp.escritorio), name: clip(sp.nome), email: clip(sp.email) }}
    />
  );
}
