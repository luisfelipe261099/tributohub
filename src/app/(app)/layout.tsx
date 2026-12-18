import { Shell } from '@/components/app/shell';
import { ToastProvider } from '@/components/ui/toast';
import { appName, getClients, getContext, getProfile } from '@/lib/session';
import { reauditIfRulesChanged } from '@/lib/reaudit-service';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { office, user, supabase } = await getContext();
  // Regras mudaram (globais ou do escritório)? Reaudita antes de mostrar os números.
  try {
    const r = await reauditIfRulesChanged(supabase, office);
    if (r) console.info('reaudit', office.id, r);
  } catch (e) {
    console.error('reaudit falhou', e);
  }
  const clients = await getClients();
  const profile = await getProfile();
  const { count: unread } = await supabase.from('alerts').select('id', { count: 'exact', head: true }).is('read_at', null);
  return (
    <ToastProvider>
      <Shell
        appName={appName()}
        office={office}
        userEmail={user.email ?? ''}
        clients={clients.map((c) => ({ id: c.id, name: c.company_name, cnpj: c.cnpj }))}
        radarCount={clients.filter((c) => c.b2b_opportunity).length}
        userName={profile.name}
        userId={user.id}
        unreadAlerts={unread ?? 0}
      >
        {children}
      </Shell>
    </ToastProvider>
  );
}
