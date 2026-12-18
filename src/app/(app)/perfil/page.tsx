import { Building2, CalendarDays, Mail, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { OfficeMark } from '@/components/office-mark';
import { buttonClass } from '@/components/ui/button';
import { formatDateTime, initials } from '@/lib/format';
import { getClients, getContext, getProfile } from '@/lib/session';
import { NameForm, PasswordForm, TutorialButton } from './forms';

const ROLE = { owner: 'Dono do escritório', admin: 'Administrador', member: 'Membro da equipe' } as const;
const PLAN: Record<string, string> = { trial: 'Teste', active: 'Ativo', past_due: 'Pagamento pendente', canceled: 'Cancelado' };

export default async function ProfilePage() {
  const { office } = await getContext();
  const profile = await getProfile();
  const clients = await getClients();
  const display = profile.name || profile.email;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Meu perfil</h1>
        <p className="mt-1 text-sm text-slate-500">Seus dados de acesso e o escritório ao qual sua conta pertence.</p>
      </div>

      <div className="flex flex-col gap-5 rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[var(--brand)] text-xl font-bold text-white">
          {initials(display) || display.slice(0, 2).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-bold text-slate-900">{profile.name || 'Sem nome cadastrado'}</p>
          <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-500">
            <span className="inline-flex items-center gap-1.5"><Mail className="h-4 w-4" />{profile.email}</span>
            <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-4 w-4" />{ROLE[profile.role] ?? profile.role}</span>
            <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" />Desde {formatDateTime(profile.created_at).split(',')[0]}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900">Dados pessoais</h2>
          <NameForm defaultName={profile.name ?? ''} />
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">E-mail de acesso</label>
            <input value={profile.email} readOnly className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-600" />
            <p className="mt-1.5 text-xs text-slate-500">Para trocar o e-mail de acesso, fale com o suporte do TributoHub.</p>
          </div>
        </section>

        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900">Trocar senha</h2>
          <PasswordForm />
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <OfficeMark name={office.name} logoUrl={office.logo_url} color={office.primary_color} size={44} />
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-400 uppercase"><Building2 className="h-3.5 w-3.5" />Escritório</p>
              <p className="font-semibold text-slate-900">{office.name}</p>
              <p className="text-xs text-slate-500">
                Plano {PLAN[office.plan_status] ?? office.plan_status} · {clients.length} cliente(s) · WhatsApp {office.whatsapp || 'não informado'}
              </p>
            </div>
          </div>
          <Link href="/settings" className={buttonClass('outline')}>Editar marca do escritório</Link>
        </div>
      </section>

      <section className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Tutorial de primeiro acesso</h2>
          <p className="mt-1 text-sm text-slate-500">Reveja o passo a passo para colocar o escritório para rodar no TributoHub.</p>
        </div>
        <TutorialButton />
      </section>
    </div>
  );
}
