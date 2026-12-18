import { BellOff, BookOpenCheck, RefreshCw, Users, Info } from 'lucide-react';
import Link from 'next/link';
import { formatDateTime } from '@/lib/format';
import { getContext } from '@/lib/session';
import { MarkReadButton } from './mark-read';

const ICON = { rule_change: BookOpenCheck, reaudit: RefreshCw, team: Users, info: Info } as const;

export default async function AlertsPage() {
  const { supabase } = await getContext();
  const { data } = await supabase.from('alerts').select('id, client_id, kind, title, body, read_at, created_at').order('created_at', { ascending: false }).limit(100);
  const alerts = (data ?? []) as { id: string; client_id: string | null; kind: keyof typeof ICON; title: string; body: string | null; read_at: string | null; created_at: string }[];
  const unread = alerts.filter((a) => !a.read_at).length;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Alertas</h1>
          <p className="mt-1 text-sm text-slate-500">Mudanças de regra, reauditorias automáticas e novidades da equipe.</p>
        </div>
        {unread > 0 && <MarkReadButton />}
      </div>
      {alerts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <BellOff className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 text-sm text-slate-600">Nenhum alerta por enquanto. Quando uma regra mudar, avisamos aqui quais clientes foram afetados.</p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          {alerts.map((a) => {
            const Icon = ICON[a.kind] ?? Info;
            const inner = (
              <div className={`flex gap-3 px-5 py-4 ${a.read_at ? '' : 'bg-[var(--brand)]/[0.04]'}`}>
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${a.read_at ? 'text-slate-400' : 'text-[var(--brand)]'}`} />
                <div className="min-w-0 flex-1">
                  <p className={`text-sm ${a.read_at ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>{a.title}</p>
                  {a.body && <p className="mt-0.5 text-sm text-slate-600">{a.body}</p>}
                  <p className="mt-1 text-xs text-slate-400">{formatDateTime(a.created_at)}</p>
                </div>
                {!a.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--brand)]" />}
              </div>
            );
            return <li key={a.id}>{a.client_id ? <Link href={`/clients/${a.client_id}`} className="block hover:bg-slate-50">{inner}</Link> : inner}</li>;
          })}
        </ul>
      )}
    </div>
  );
}
