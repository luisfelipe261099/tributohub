'use client';
import { Copy, Mail, MessageCircle, Send, Trash2, UserMinus, Users } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { artigo } from '@/lib/artigo';
import { createInvite, removeMember, revokeInvite } from './actions';

const ROLE = { owner: 'Dono', admin: 'Administrador', member: 'Membro' } as const;

export function TeamView(props: {
  officeName: string;
  meId: string;
  canManage: boolean;
  members: { id: string; label: string; email: string; role: keyof typeof ROLE; clients: number }[];
  invites: { id: string; email: string; role: string; expires_at: string; link: string }[];
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'member' | 'admin'>('member');
  const [lastLink, setLastLink] = useState<string | null>(null);
  const msg = (link: string) => `Oi! Te convidei para a equipe ${artigo(props.officeName, 'da', 'do')} ${props.officeName} no TributoHub. Crie sua senha por aqui: ${link}`;
  const copy = async (t: string) => {
    try {
      await navigator.clipboard.writeText(t);
      toast('Link copiado', 'ok');
    } catch {
      toast('Não foi possível copiar', 'error');
    }
  };
  const run = (fn: () => Promise<unknown>, ok: string) =>
    start(async () => {
      try {
        await fn();
        toast(ok, 'ok');
      } catch (e) {
        toast((e as Error).message, 'error');
      }
    });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Equipe</h1>
        <p className="mt-1 text-sm text-slate-500">Cada pessoa vê os mesmos clientes do escritório. Defina responsáveis e tarefas em cada cliente.</p>
      </div>

      {props.canManage && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900">Convidar pessoa</h2>
          <form
            className="mt-3 flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                try {
                  const link = await createInvite(email, role);
                  setLastLink(link);
                  setEmail('');
                  toast('Convite criado. Envie o link para a pessoa.', 'ok');
                } catch (err) {
                  toast((err as Error).message, 'error');
                }
              });
            }}
          >
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@escritorio.com.br"
              aria-label="E-mail da pessoa"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <select value={role} onChange={(e) => setRole(e.target.value as 'member' | 'admin')} aria-label="Papel" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
              <option value="member">Membro</option>
              <option value="admin">Administrador</option>
            </select>
            <Button type="submit" disabled={pending}>
              <Send className="h-4 w-4" /> Gerar convite
            </Button>
          </form>
          {lastLink && (
            <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
              <p className="text-xs font-medium text-emerald-800">Link de convite (vale 7 dias, só para esse e-mail):</p>
              <p className="mt-1 font-mono text-xs break-all text-slate-700">{lastLink}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => copy(lastLink)}>
                  <Copy className="h-3.5 w-3.5" /> Copiar
                </Button>
                <a href={`https://wa.me/?text=${encodeURIComponent(msg(lastLink))}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700">
                  <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                </a>
                <a href={`mailto:?subject=${encodeURIComponent('Convite para a equipe no TributoHub')}&body=${encodeURIComponent(msg(lastLink))}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50">
                  <Mail className="h-3.5 w-3.5" /> E-mail
                </a>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
          <Users className="h-4 w-4 text-[var(--brand)]" />
          <h2 className="text-sm font-semibold text-slate-900">Pessoas ({props.members.length})</h2>
        </div>
        <ul className="divide-y divide-slate-100">
          {props.members.map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-5 py-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">
                {m.label.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900">
                  {m.label} {m.id === props.meId && <span className="text-xs font-normal text-slate-400">(você)</span>}
                </p>
                <p className="truncate text-xs text-slate-500">{m.email}</p>
              </div>
              <span className="hidden text-xs text-slate-500 sm:inline">{m.clients} cliente(s)</span>
              <span className="rounded-full border border-slate-200 px-2 py-0.5 text-xs text-slate-600">{ROLE[m.role]}</span>
              {props.canManage && m.role !== 'owner' && m.id !== props.meId && (
                <button
                  onClick={() => confirm(`Remover ${m.label} da equipe?`) && run(() => removeMember(m.id), 'Pessoa removida')}
                  disabled={pending}
                  title="Remover da equipe"
                  className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <UserMinus className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {props.canManage && props.invites.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <h2 className="border-b border-slate-100 px-5 py-4 text-sm font-semibold text-slate-900">Convites pendentes</h2>
          <ul className="divide-y divide-slate-100">
            {props.invites.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                <span className="min-w-0 flex-1 truncate">{i.email}</span>
                <span className="text-xs text-slate-500">{new Date(i.expires_at) < new Date() ? 'expirado' : `até ${new Date(i.expires_at).toLocaleDateString('pt-BR')}`}</span>
                <button onClick={() => copy(i.link)} title="Copiar link" className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                  <Copy className="h-4 w-4" />
                </button>
                <button onClick={() => run(() => revokeInvite(i.id), 'Convite cancelado')} disabled={pending} title="Cancelar convite" className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
