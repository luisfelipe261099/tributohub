import { appName } from '@/lib/session';
import { AuthForm } from '../auth-form';

const NOTICES: Record<string, string> = {
  'link-invalido': 'O link de confirmação expirou ou já foi usado. Entre com seu e-mail e senha.',
  'sem-escritorio': 'Sua conta não está ligada a um escritório. Fale com o suporte.',
};

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  return <AuthForm mode="login" appName={appName()} notice={erro ? NOTICES[erro] : undefined} />;
}
