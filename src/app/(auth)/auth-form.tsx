'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { login, signup, type AuthState } from './actions';

const input =
  'w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300';

export interface SignupPrefill {
  office_name?: string;
  name?: string;
  email?: string;
}

export function AuthForm({
  mode,
  appName,
  notice,
  invite,
  prefill,
}: {
  mode: 'login' | 'signup';
  appName: string;
  notice?: string;
  invite?: { token: string; office_name: string; email: string } | null;
  prefill?: SignupPrefill;
}) {
  const [state, action, pending] = useActionState<AuthState, FormData>(mode === 'login' ? login : signup, undefined);
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#4F46E5] font-bold text-white shadow-sm">TH</div>
          <div>
            <p className="font-bold tracking-tight text-slate-900">{appName}</p>
            <p className="text-xs text-slate-500">Hub de Transição Tributária 2027</p>
          </div>
        </div>
        <form action={action} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" style={{ ['--brand' as string]: '#4F46E5' }}>
          <h1 className="text-lg font-bold text-slate-900">{mode === 'login' ? 'Entrar no painel do escritório' : invite ? `Entrar na equipe de ${invite.office_name}` : 'Criar conta do escritório'}</h1>
          {mode === 'signup' && invite && (
            <p className="rounded-lg border border-indigo-100 bg-indigo-50 p-2.5 text-xs text-indigo-800">
              Você foi convidado para a equipe. Crie sua senha para acessar os clientes do escritório.
              <input type="hidden" name="invite_token" value={invite.token} />
            </p>
          )}
          {mode === 'signup' && (
            <>
              {!invite && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">Nome do escritório</label>
                  <input name="office_name" required defaultValue={prefill?.office_name} className={input} placeholder="Contabilidade Oliveira & Associados" />
                </div>
              )}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">Seu nome</label>
                <input name="name" defaultValue={prefill?.name} className={input} placeholder="Ana Oliveira" />
              </div>
            </>
          )}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">E-mail</label>
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              defaultValue={invite?.email ?? prefill?.email}
              readOnly={Boolean(invite)}
              className={`${input} ${invite ? 'bg-slate-50 text-slate-600' : ''}`}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">Senha</label>
            <input name="password" type="password" required minLength={mode === 'signup' ? 8 : undefined} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} className={input} />
          </div>
          {notice && !state && <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">{notice}</p>}
          {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">{state.error}</p>}
          {state?.info && <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-700">{state.info}</p>}
          <Button className="w-full" disabled={pending}>
            {pending ? 'Aguarde…' : mode === 'login' ? 'Entrar' : 'Criar conta'}
          </Button>
          <p className="text-center text-xs text-slate-500">
            {mode === 'login' ? (
              <>
                Ainda não tem conta? <Link href="/signup" className="font-semibold text-slate-800 underline">Cadastre o escritório</Link>
              </>
            ) : (
              <>
                Já tem conta? <Link href="/login" className="font-semibold text-slate-800 underline">Entrar</Link>
              </>
            )}
          </p>
        </form>
      </div>
    </div>
  );
}
