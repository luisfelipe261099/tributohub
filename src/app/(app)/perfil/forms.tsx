'use client';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useRef, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { changePassword, saveName, setOnboardingCompleted, type ProfileState } from './actions';

const input = 'w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300';

function useResultToast(state: ProfileState) {
  const toast = useToast();
  useEffect(() => {
    if (state?.ok) toast(state.ok);
    if (state?.error) toast(state.error, 'error');
  }, [state, toast]);
}

export function NameForm({ defaultName }: { defaultName: string }) {
  const [state, action, pending] = useActionState<ProfileState, FormData>(saveName, undefined);
  useResultToast(state);
  return (
    <form action={action} className="space-y-3">
      <div>
        <label htmlFor="name" className="mb-1.5 block text-xs font-semibold text-slate-700">Seu nome</label>
        <input id="name" name="name" defaultValue={defaultName} required minLength={2} autoComplete="name" className={input} />
      </div>
      {state?.error && <p className="text-xs text-red-600">{state.error}</p>}
      <Button disabled={pending}>{pending ? 'Salvando…' : 'Salvar nome'}</Button>
    </form>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState<ProfileState, FormData>(changePassword, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useResultToast(state);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-3">
      <div>
        <label htmlFor="current" className="mb-1.5 block text-xs font-semibold text-slate-700">Senha atual</label>
        <input id="current" name="current" type="password" required autoComplete="current-password" className={input} />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="password" className="mb-1.5 block text-xs font-semibold text-slate-700">Nova senha</label>
          <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" className={input} />
        </div>
        <div>
          <label htmlFor="confirm" className="mb-1.5 block text-xs font-semibold text-slate-700">Repita a nova senha</label>
          <input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" className={input} />
        </div>
      </div>
      {state?.error && <p className="text-xs text-red-600">{state.error}</p>}
      {state?.ok && <p className="text-xs text-emerald-600">{state.ok}</p>}
      <Button disabled={pending}>{pending ? 'Trocando…' : 'Trocar senha'}</Button>
    </form>
  );
}

export function TutorialButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await setOnboardingCompleted(false);
          try { localStorage.removeItem('th_welcome_seen'); } catch {}
          router.push('/primeiros-passos');
        })
      }
    >
      Rever tutorial
    </Button>
  );
}
