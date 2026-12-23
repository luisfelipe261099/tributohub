'use client';
import { ArrowRight, CheckCircle2, FileArchive, Loader2, Lock, ShieldCheck, Sparkles, UploadCloud, XCircle, AlertTriangle } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useRef, useState } from 'react';
import type { DiagnosticSummary } from '@/lib/fiscal/diagnostic';
import { submitLead, type LeadState } from './actions';

const BRAND = '#4F46E5';
const SEM = {
  vermelho: { label: 'Crítico', cls: 'bg-red-50 text-red-700 border-red-200', bar: '#ef4444', text: 'Há erros que podem fazer a nota ser rejeitada ou o imposto sair errado a partir de março de 2027.' },
  amarelo: { label: 'Atenção', cls: 'bg-amber-50 text-amber-700 border-amber-200', bar: '#f59e0b', text: 'A base está boa, mas há pontos para ajustar antes de março de 2027.' },
  verde: { label: 'Pronto', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', bar: '#10b981', text: 'As notas analisadas já estão preparadas para IBS e CBS.' },
  sem_dados: { label: 'Sem dados', cls: 'bg-slate-50 text-slate-600 border-slate-200', bar: '#94a3b8', text: 'Não encontramos itens de venda suficientes para avaliar.' },
} as const;

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const field = 'w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-200';

type Result = DiagnosticSummary & { truncated?: boolean };

export function DiagnosticClient({ welcome }: { welcome?: { nome: string; escritorio: string; email: string } | null }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [lead, leadAction, leadPending] = useActionState<LeadState, FormData>(submitLead, welcome ? { ok: true, prefill: welcome } : undefined);
  const unlocked = Boolean(lead?.ok);

  async function send(files: File[]) {
    if (!files.length) return;
    const size = files.reduce((a, f) => a + f.size, 0);
    if (size > 4 * 1024 * 1024) {
      setError('No diagnóstico grátis o limite é 4 MB. Envie um .zip menor (ex.: 1 mês de notas).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      files.forEach((f) => fd.append('files', f));
      const res = await fetch('/api/diagnostico', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Falha no diagnóstico');
      setResult(data);
      requestAnimationFrame(() => document.getElementById('resultado')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function tryDemo() {
    setBusy(true);
    try {
      const blob = await (await fetch('/demo/padaria-central-demo.zip')).blob();
      await send([new File([blob], 'padaria-central-demo.zip', { type: 'application/zip' })]);
    } catch {
      setBusy(false);
      setError('Não foi possível carregar o exemplo.');
    }
  }

  const sem = result ? SEM[result.semaphore] : null;
  const visible = result ? (unlocked ? result.issues : result.issues.slice(0, 3)) : [];
  const hidden = result ? Math.max(0, result.issues.length - 3) : 0;

  return (
    <div className="min-h-screen bg-slate-50" style={{ ['--brand' as string]: BRAND }}>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ background: BRAND }}>TH</div>
            <span className="font-bold tracking-tight text-slate-900">TributoHub</span>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Link href="/login" className="rounded-lg px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-100">Entrar</Link>
            <Link href="/signup" className="rounded-lg px-3 py-1.5 font-medium text-white" style={{ background: BRAND }}>Criar conta</Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-10 px-4 py-10 sm:px-6 sm:py-14">
        {welcome && (
          <p className="mx-auto max-w-2xl rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center text-sm text-emerald-800">
            Recebemos seu cadastro{welcome.nome ? `, ${welcome.nome.split(' ')[0]}` : ''}! Enquanto isso, faça o diagnóstico com os XMLs de um cliente — o resultado completo já está liberado.
          </p>
        )}
        <section className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
            <Sparkles className="h-3.5 w-3.5" /> Diagnóstico grátis · sem cadastro para ver a nota
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-balance text-slate-900 sm:text-4xl">
            As notas do seu cliente estão prontas para IBS e CBS?
          </h1>
          <p className="mt-3 text-base text-pretty text-slate-600">
            Envie os XMLs de venda de um cliente. Em segundos você vê a nota de prontidão e os produtos com código errado para 2027.
          </p>
        </section>

        <section>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              send([...e.dataTransfer.files]);
            }}
            onClick={() => !busy && inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
            className={`mx-auto flex max-w-2xl cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed bg-white px-6 py-10 text-center transition ${drag ? 'border-indigo-400 bg-indigo-50/40' : 'border-slate-300 hover:border-indigo-300'}`}
          >
            {busy ? <Loader2 className="h-10 w-10 animate-spin text-indigo-500" /> : <UploadCloud className="h-10 w-10 text-indigo-500" />}
            <p className="mt-3 font-semibold text-slate-900">{busy ? 'Analisando as notas…' : 'Arraste o .zip com os XMLs aqui'}</p>
            <p className="mt-1 text-sm text-slate-500">ou clique para escolher · NF-e, NFC-e e <span className="whitespace-nowrap">NFS-e</span> · até 4 MB</p>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".zip,.xml"
              className="hidden"
              onChange={(e) => {
                send([...(e.target.files ?? [])]);
                e.target.value = '';
              }}
            />
          </div>
          <div className="mx-auto mt-3 flex max-w-2xl flex-col items-center justify-between gap-2 text-xs text-slate-500 sm:flex-row">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600" /> As notas são lidas na hora e não ficam guardadas.
            </span>
            <button onClick={tryDemo} disabled={busy} className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-indigo-700 hover:underline disabled:opacity-50">
              <FileArchive className="h-4 w-4" /> Não tem XML agora? Testar com notas de exemplo
            </button>
          </div>
          {error && <p className="mx-auto mt-4 max-w-2xl rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        </section>

        {result && sem && (
          <section id="resultado" className="scroll-mt-6 space-y-5">
            <div className="grid gap-4 md:grid-cols-[260px_1fr]">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
                <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Prontidão para 2027</p>
                <p className="mt-2 text-5xl font-bold tracking-tight text-slate-900">
                  {result.score ?? '—'}
                  <span className="text-lg font-medium text-slate-400">/100</span>
                </p>
                <div className="mx-auto mt-3 h-2 w-full max-w-[180px] overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full" style={{ width: `${result.score ?? 0}%`, background: sem.bar }} />
                </div>
                <span className={`mt-4 inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${sem.cls}`}>{sem.label}</span>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <p className="text-base font-semibold text-slate-900">{sem.text}</p>
                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    ['Notas lidas', result.files.parsed.toLocaleString('pt-BR')],
                    ['Produtos', result.products.toLocaleString('pt-BR')],
                    ['Com pendência', result.productsWithIssues.toLocaleString('pt-BR')],
                    ['Vendas para empresas', result.b2bPercent === null ? '—' : `${Math.round(result.b2bPercent)}%`],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-lg bg-slate-50 p-3">
                      <p className="text-[11px] text-slate-500">{k}</p>
                      <p className="mt-0.5 text-lg font-bold text-slate-900">{v}</p>
                    </div>
                  ))}
                </div>
                {result.b2bPercent !== null && result.b2bPercent > 40 && (
                  <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                    Mais de 40% das vendas são para empresas. Se o cliente for do Simples, vale simular o recolhimento de IBS/CBS por fora — os compradores vão olhar o crédito.
                  </p>
                )}
                {result.truncated && <p className="mt-3 text-xs text-slate-500">Analisamos as primeiras 600 notas. Na conta completa não há esse limite.</p>}
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 px-6 py-4">
                <h2 className="text-sm font-semibold text-slate-900">Produtos que precisam de ajuste</h2>
                <p className="text-xs text-slate-500">{result.productsWithIssues ? 'Ordenados por gravidade e valor vendido' : 'Nenhuma pendência encontrada'}</p>
              </div>
              <ul className="divide-y divide-slate-100">
                {visible.map((p, i) => (
                  <li key={i} className="flex gap-3 px-6 py-4">
                    {p.severity === 'critico' ? <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" /> : <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />}
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-slate-900">{p.description}</p>
                      <p className="mt-0.5 text-sm text-slate-600">{p.simple_message}</p>
                      {unlocked && (
                        <p className="mt-1 font-mono text-xs text-slate-500">
                          NCM/NBS {p.ncm || '—'} · cClassTrib na nota {p.found || '(vazio)'} → sugerido {p.suggested || '—'}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-sm font-medium text-slate-500">{brl(p.total_value)}</span>
                  </li>
                ))}
              </ul>

              {!unlocked && hidden > 0 && (
                <div className="relative border-t border-slate-100">
                  <div aria-hidden className="pointer-events-none space-y-3 px-6 py-5 blur-[5px] select-none">
                    {result.issues.slice(3, 6).map((p, i) => (
                      <div key={i}>
                        <p className="font-medium text-slate-900">{p.description}</p>
                        <p className="text-sm text-slate-600">{p.simple_message}</p>
                      </div>
                    ))}
                  </div>
                  <div className="absolute inset-0 flex items-center justify-center bg-white/40">
                    <span className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow">
                      <Lock className="h-4 w-4" /> Mais {hidden} produto(s) e os códigos sugeridos
                    </span>
                  </div>
                </div>
              )}
            </div>

            {!unlocked ? (
              <form action={leadAction} className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-sm sm:p-8">
                <h2 className="text-lg font-bold text-slate-900">Liberar o diagnóstico completo</h2>
                <p className="mt-1 text-sm text-slate-600">Veja todos os produtos com o código cClassTrib sugerido. Se quiser, um especialista mostra a plataforma completa para o seu escritório.</p>
                <input type="hidden" name="diagnostic" value={JSON.stringify({ ...result, issues: undefined })} />
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <input name="name" required placeholder="Seu nome" className={field} />
                  <input name="office_name" required placeholder="Nome do escritório" className={field} />
                  <input name="email" type="email" required placeholder="E-mail" className={field} />
                  <input name="whatsapp" inputMode="tel" placeholder="WhatsApp (opcional)" className={field} />
                  <select name="clients_count" defaultValue="" className={field}>
                    <option value="" disabled>Quantos clientes o escritório atende?</option>
                    <option value="20">Até 30</option>
                    <option value="60">31 a 100</option>
                    <option value="200">101 a 300</option>
                    <option value="500">Mais de 300</option>
                  </select>
                  <button disabled={leadPending} className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-60" style={{ background: BRAND }}>
                    {leadPending ? 'Enviando…' : 'Ver diagnóstico completo'} <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
                {lead?.error && <p className="mt-3 text-sm text-red-600">{lead.error}</p>}
                <p className="mt-3 text-xs text-slate-400">Guardamos só seus dados de contato e o resumo (nota e quantidades), nunca as notas fiscais.</p>
              </form>
            ) : (
              <div className="flex flex-col items-start justify-between gap-4 rounded-2xl p-6 text-white shadow-sm sm:flex-row sm:items-center sm:p-8" style={{ background: BRAND }}>
                <div>
                  <p className="flex items-center gap-2 text-lg font-bold">
                    <CheckCircle2 className="h-5 w-5" /> Diagnóstico liberado
                  </p>
                  <p className="mt-1 max-w-xl text-sm text-indigo-100">
                    Na conta do escritório você salva este cliente, baixa a planilha De-Para para o ERP, simula o impacto 2027–2033 em PDF com a sua marca e manda o portal do cliente pelo WhatsApp.
                  </p>
                </div>
                <Link
                  href={`/signup?${new URLSearchParams(lead?.prefill ?? {}).toString()}`}
                  className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-white px-5 py-3 text-sm font-semibold text-indigo-700 shadow hover:bg-indigo-50"
                >
                  Criar conta grátis <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            )}
          </section>
        )}

        <section className="grid gap-4 border-t border-slate-200 pt-10 sm:grid-cols-3">
          {[
            ['Lê NF-e, NFC-e e NFS-e', 'Confere NCM, CST e cClassTrib de cada item contra as regras da LC 214/2025.'],
            ['Fala a língua do cliente', 'Mensagens prontas, sem juridiquês, para mandar no WhatsApp.'],
            ['Com a marca do escritório', 'Portal e PDFs saem com o seu logo e as suas cores.'],
          ].map(([t, d]) => (
            <div key={t}>
              <p className="font-semibold text-slate-900">{t}</p>
              <p className="mt-1 text-sm text-slate-600">{d}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
