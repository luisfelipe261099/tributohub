'use client';
import { Plus, Power, RefreshCw, Trash2 } from 'lucide-react';
import { useActionState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { createRule, deleteRule, reauditNow, toggleRule, type RuleState } from './actions';

const input = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm';

export function RuleForm() {
  const [state, action, pending] = useActionState<RuleState, FormData>(createRule, undefined);
  return (
    <form action={action} className="grid gap-3 md:grid-cols-[110px_150px_150px_170px_1fr_auto] md:items-end">
      <label className="text-xs font-medium text-slate-600">
        Tipo
        <select name="code_type" className={`${input} mt-1`} defaultValue="NCM">
          <option value="NCM">NCM</option>
          <option value="NBS">NBS</option>
        </select>
      </label>
      <label className="text-xs font-medium text-slate-600">
        Começa com
        <input name="prefix" required inputMode="numeric" placeholder="19059090" className={`${input} mt-1 font-mono`} />
      </label>
      <label className="text-xs font-medium text-slate-600">
        cClassTrib
        <input name="cclasstrib" required inputMode="numeric" maxLength={6} placeholder="200003" className={`${input} mt-1 font-mono`} />
      </label>
      <label className="text-xs font-medium text-slate-600">
        Alíquota
        <select name="rate_type" className={`${input} mt-1`} defaultValue="integral">
          <option value="integral">Integral</option>
          <option value="aliquota_zero">Alíquota zero</option>
          <option value="reducao_60">Redução 60%</option>
          <option value="reducao_30">Redução 30%</option>
          <option value="isencao">Isenção</option>
          <option value="monofasica">Monofásica</option>
        </select>
      </label>
      <label className="text-xs font-medium text-slate-600">
        Descrição
        <input name="description" required maxLength={200} placeholder="Ex.: Bolos da padaria" className={`${input} mt-1`} />
      </label>
      <Button type="submit" disabled={pending}>
        <Plus className="h-4 w-4" /> {pending ? 'Reauditando…' : 'Adicionar'}
      </Button>
      {(state?.error || state?.ok) && (
        <p className={`text-sm md:col-span-6 ${state.error ? 'text-red-600' : 'text-emerald-700'}`}>{state.error ?? state.ok}</p>
      )}
    </form>
  );
}

export function RuleRowActions({ id, active }: { id: string; active: boolean }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ changed: number; clients: number }>) =>
    start(async () => {
      try {
        const r = await fn();
        toast(r.changed ? `${r.changed} item(ns) reavaliado(s) em ${r.clients} cliente(s)` : 'Feito. Nenhum item afetado.', 'ok');
      } catch (e) {
        toast((e as Error).message, 'error');
      }
    });
  return (
    <div className="inline-flex gap-1">
      <button onClick={() => run(() => toggleRule(id, !active))} disabled={pending} title={active ? 'Desativar' : 'Reativar'} className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
        <Power className="h-4 w-4" />
      </button>
      <button onClick={() => run(() => deleteRule(id))} disabled={pending} title="Excluir" className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

export function ReauditButton() {
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="dark"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await reauditNow();
          toast(`${r.checked} itens conferidos · ${r.changed} mudaram`, 'ok');
        })
      }
    >
      <RefreshCw className={`h-4 w-4 ${pending ? 'animate-spin' : ''}`} /> Reauditar agora
    </Button>
  );
}
