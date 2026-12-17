import { Shell } from '@/components/app/shell';
import { ToastProvider } from '@/components/ui/toast';
import { appName, getClients, getContext } from '@/lib/session';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { office, user } = await getContext();
  const clients = await getClients();
  return (
    <ToastProvider>
      <Shell
        appName={appName()}
        office={office}
        userEmail={user.email ?? ''}
        clients={clients.map((c) => ({ id: c.id, name: c.company_name, cnpj: c.cnpj }))}
        radarCount={clients.filter((c) => c.b2b_opportunity).length}
      >
        {children}
      </Shell>
    </ToastProvider>
  );
}
