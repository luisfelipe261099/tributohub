'use client';
import { Bell, BookOpenCheck, ChevronRight, CircleHelp, CircleUserRound, LayoutDashboard, LogOut, Menu, Radar, Settings, UploadCloud, UserPlus, Users, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { OfficeMark } from '@/components/office-mark';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import type { Office } from '@/lib/session';
import { logout } from '@/app/(auth)/actions';
import { GuidedTour, startTour } from './guided-tour';
import { UploadModal, type ClientOption } from './upload-modal';

const PLAN_LABEL: Record<string, string> = { trial: 'Teste', active: 'Ativo', past_due: 'Pagamento pendente', canceled: 'Cancelado' };

export function Shell({
  children,
  office,
  appName,
  userEmail,
  clients,
  radarCount,
  userName,
  userId,
  unreadAlerts,
}: {
  children: React.ReactNode;
  office: Office;
  appName: string;
  userEmail: string;
  clients: ClientOption[];
  radarCount: number;
  userName: string | null;
  userId: string;
  unreadAlerts: number;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const openHelp = () => {
    if (pathname.startsWith('/dashboard')) return startTour();
    try { localStorage.setItem('th_tour_start', '1'); } catch {}
    router.push('/dashboard');
  };
  const [mobileOpen, setMobileOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  useEffect(() => {
    const open = () => setUploadOpen(true);
    window.addEventListener('th:open-upload', open);
    return () => window.removeEventListener('th:open-upload', open);
  }, []);
  const currentClientId = pathname.match(/^\/clients\/([0-9a-f-]{36})/)?.[1];
  const currentClient = clients.find((c) => c.id === currentClientId);

  const title = pathname.startsWith('/dashboard')
    ? 'Dashboard Geral'
    : pathname.startsWith('/clients/new')
      ? 'Novo Cliente'
      : currentClient
        ? currentClient.name
        : pathname.startsWith('/radar')
          ? 'Radar Comercial B2B'
          : pathname.startsWith('/settings')
            ? 'Configurações White-Label'
            : pathname.startsWith('/perfil')
              ? 'Meu perfil'
              : pathname.startsWith('/regras')
                ? 'Regras de classificação'
                : pathname.startsWith('/equipe')
                  ? 'Equipe'
                  : pathname.startsWith('/alertas')
                    ? 'Alertas'
                    : '';

  const nav = [
    { href: '/dashboard', label: 'Dashboard Geral', icon: LayoutDashboard, active: pathname.startsWith('/dashboard') || !!currentClient, tour: 'nav-dashboard' },
    { href: '/clients/new', label: 'Novo Cliente', icon: UserPlus, active: pathname.startsWith('/clients/new'), tour: 'nav-new-client' },
    { href: '/radar', label: 'Radar Comercial B2B', icon: Radar, active: pathname.startsWith('/radar'), badge: radarCount, tour: 'nav-radar' },
    { href: '/regras', label: 'Regras e alertas', icon: BookOpenCheck, active: pathname.startsWith('/regras') || pathname.startsWith('/alertas'), tour: 'nav-rules' },
  ];
  const navAccount = [
    { href: '/equipe', label: 'Equipe', icon: Users, active: pathname.startsWith('/equipe') },
    { href: '/perfil', label: 'Meu perfil', icon: CircleUserRound, active: pathname.startsWith('/perfil') },
  ];

  const Sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2.5 border-b border-slate-200/80 px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--brand)] text-sm font-bold text-white shadow-sm">TH</div>
        <div>
          <p className="text-sm leading-none font-bold tracking-tight text-slate-900">{appName}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Transição 2027</p>
        </div>
      </div>
      <nav className="flex-1 space-y-1 p-3">
        <p className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Gestão</p>
        {nav.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            data-tour={n.tour}
            onClick={() => setMobileOpen(false)}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition',
              n.active ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
            )}
          >
            <n.icon className="h-4 w-4" />
            {n.label}
            {!!n.badge && <span className="ml-auto rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">{n.badge}</span>}
          </Link>
        ))}
        <p className="px-3 pt-5 pb-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Marca & Experiência</p>
        <Link
          href="/settings"
          data-tour="nav-whitelabel"
          onClick={() => setMobileOpen(false)}
          className={cn(
            'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition',
            pathname.startsWith('/settings') ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
          )}
        >
          <Settings className="h-4 w-4" />
          White-Label
        </Link>
        <p className="px-3 pt-5 pb-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Conta</p>
        {navAccount.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            onClick={() => setMobileOpen(false)}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition',
              n.active ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
            )}
          >
            <n.icon className="h-4 w-4" />
            {n.label}
          </Link>
        ))}
      </nav>
      <div className="border-t border-slate-200/80 p-3">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50 p-3">
          <OfficeMark name={office.name} logoUrl={office.logo_url} color={office.primary_color} />
          <Link href="/perfil" onClick={() => setMobileOpen(false)} className="min-w-0 flex-1 hover:opacity-80">
            <p className="truncate text-xs font-semibold text-slate-900">{userName || office.name}</p>
            <p className="truncate text-[11px] text-slate-500" title={userEmail}>
              {userName ? office.name : `Plano · ${PLAN_LABEL[office.plan_status] ?? office.plan_status}`}
            </p>
          </Link>
          <form action={logout}>
            <button title="Sair" className="cursor-pointer rounded-md p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700">
              <LogOut className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen" style={{ ['--brand' as string]: office.primary_color }}>
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-slate-200 bg-white lg:block">{Sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 h-full w-64 max-w-[80vw] bg-white shadow-xl">
            <button onClick={() => setMobileOpen(false)} className="absolute top-4 right-3 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
              <X className="h-4 w-4" />
            </button>
            {Sidebar}
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button onClick={() => setMobileOpen(true)} className="-ml-2 rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Menu">
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-slate-400 sm:inline">{appName}</span>
              <ChevronRight className="hidden h-4 w-4 text-slate-300 sm:inline" />
              <span className="truncate font-semibold text-slate-900">{title}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
          <Link
            href="/alertas"
            title="Alertas"
            aria-label={unreadAlerts ? `${unreadAlerts} alertas não lidos` : 'Alertas'}
            className="relative rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <Bell className="h-5 w-5" />
            {unreadAlerts > 0 && (
              <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                {unreadAlerts > 9 ? '9+' : unreadAlerts}
              </span>
            )}
          </Link>
          <button
            onClick={openHelp}
            data-tour="help"
            title="Tour guiado"
            aria-label="Abrir tour guiado"
            className="cursor-pointer rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <CircleHelp className="h-5 w-5" />
          </button>
          <Button data-tour="upload" onClick={() => setUploadOpen(true)}>
            <UploadCloud className="h-4 w-4" />
            <span className="hidden sm:inline">Novo Upload de XML (.zip)</span>
            <span className="sm:hidden">Upload</span>
          </Button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-8">{children}</main>
      </div>
      <GuidedTour storageKey={`th_tour_v1_${userId}`} autoStart={pathname.startsWith('/dashboard')} />
      <UploadModal open={uploadOpen} onClose={() => setUploadOpen(false)} clients={clients} defaultClientId={currentClientId} />
    </div>
  );
}
