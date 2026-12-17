'use client';
import { useActionState, useState } from 'react';
import { Button } from '@/components/ui/button';
import { createClientAction, type FormState } from '../actions';

const input = 'w-full rounded-lg border border-slate-200 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300';

function maskCnpj(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

export function NewClientForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createClientAction, undefined);
  const [cnpj, setCnpj] = useState('');
  return (
    <form action={action} className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
      <div>
        <label className="mb-1.5 block text-xs font-semibold text-slate-700">CNPJ</label>
        <input name="cnpj" required value={cnpj} onChange={(e) => setCnpj(maskCnpj(e.target.value))} placeholder="00.000.000/0000-00" className={`${input} font-mono`} />
      </div>
      <div>
        <label className="mb-1.5 block text-xs font-semibold text-slate-700">Razão Social</label>
        <input name="company_name" required placeholder="Padaria Central LTDA" className={input} />
      </div>
      <div>
        <label className="mb-1.5 block text-xs font-semibold text-slate-700">Regime Tributário</label>
        <select name="tax_regime" required defaultValue="simples_nacional" className={`${input} bg-white`}>
          <option value="simples_nacional">Simples Nacional</option>
          <option value="lucro_presumido">Lucro Presumido</option>
          <option value="lucro_real">Lucro Real</option>
          <option value="mei">MEI</option>
        </select>
      </div>
      {state?.error && <p className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">{state.error}</p>}
      <Button disabled={pending}>{pending ? 'Salvando…' : 'Cadastrar cliente'}</Button>
    </form>
  );
}
