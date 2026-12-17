import { getContext } from '@/lib/session';
import { SettingsForm } from './settings-form';

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ bemvindo?: string }> }) {
  const { office } = await getContext();
  const { bemvindo } = await searchParams;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Configurações White-Label</h1>
        <p className="mt-1 text-sm text-slate-500">
          {bemvindo ? 'Bem-vindo! Comece configurando a marca do escritório. ' : ''}Personalize o Portal Semáforo e os relatórios em PDF com a identidade visual do seu escritório.
        </p>
      </div>
      <SettingsForm office={office} />
    </div>
  );
}
