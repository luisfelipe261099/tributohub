import { Bell, Globe2, Building2 } from 'lucide-react';
import Link from 'next/link';
import { getContext } from '@/lib/session';
import { RuleForm, RuleRowActions, ReauditButton } from './rule-client';

const RATE_LABEL: Record<string, string> = {
  integral: 'Integral',
  aliquota_zero: 'Alíquota zero',
  reducao_60: 'Redução 60%',
  reducao_30: 'Redução 30%',
  isencao: 'Isenção',
  monofasica: 'Monofásica',
};

interface Rule {
  id: string;
  office_id: string | null;
  code_type: 'NCM' | 'NBS';
  ncm_prefix: string;
  expected_cclasstrib: string;
  rate_type: string;
  description: string;
  legal_basis: string | null;
  active: boolean;
  updated_at: string;
}

export default async function RulesPage() {
  const { supabase, office } = await getContext();
  const [{ data }, { count: unread }] = await Promise.all([
    supabase.from('tax_rules').select('*').order('code_type').order('ncm_prefix'),
    supabase.from('alerts').select('id', { count: 'exact', head: true }).is('read_at', null),
  ]);
  const rules = (data ?? []) as Rule[];
  const mine = rules.filter((r) => r.office_id === office.id);
  const global = rules.filter((r) => r.office_id === null && r.active);

  const Table = ({ list, editable }: { list: Rule[]; editable: boolean }) => (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
          <tr>
            <th className="px-4 py-2.5 font-medium">Código começa com</th>
            <th className="px-4 py-2.5 font-medium">cClassTrib esperado</th>
            <th className="px-4 py-2.5 font-medium">Alíquota</th>
            <th className="px-4 py-2.5 font-medium">Descrição</th>
            {editable && <th className="px-4 py-2.5" />}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {list.map((r) => (
            <tr key={r.id} className={r.active ? '' : 'opacity-50'}>
              <td className="px-4 py-2.5 font-mono text-xs">
                {r.code_type} {r.ncm_prefix || <span className="font-sans text-slate-400">(qualquer)</span>}
              </td>
              <td className="px-4 py-2.5 font-mono text-xs">{r.expected_cclasstrib}</td>
              <td className="px-4 py-2.5 text-xs">{RATE_LABEL[r.rate_type] ?? r.rate_type}</td>
              <td className="px-4 py-2.5 text-xs text-slate-600">
                {r.description}
                {r.legal_basis && <span className="block text-[11px] text-slate-400">{r.legal_basis}</span>}
              </td>
              {editable && (
                <td className="px-4 py-2.5 text-right">
                  <RuleRowActions id={r.id} active={r.active} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Regras de classificação</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Quando uma regra muda — sua ou da tabela oficial — todos os clientes são reauditados automaticamente, sem reenviar XML, e você recebe um alerta dizendo quem foi afetado.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/alertas" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
            <Bell className="h-4 w-4" /> Alertas{unread ? ` (${unread})` : ''}
          </Link>
          <ReauditButton />
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
          <Building2 className="h-4 w-4 text-[var(--brand)]" />
          <h2 className="text-sm font-semibold text-slate-900">Regras do escritório</h2>
          <span className="text-xs text-slate-500">· valem só para os seus clientes e têm prioridade</span>
        </div>
        <div className="p-5">
          <RuleForm />
        </div>
        {mine.length > 0 ? <Table list={mine} editable /> : <p className="px-5 pb-5 text-sm text-slate-500">Nenhuma regra própria ainda.</p>}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
          <Globe2 className="h-4 w-4 text-slate-500" />
          <h2 className="text-sm font-semibold text-slate-900">Tabela base da plataforma</h2>
          <span className="text-xs text-slate-500">· {global.length} regras, atualizadas por nós</span>
        </div>
        <Table list={global} editable={false} />
      </section>
    </div>
  );
}
