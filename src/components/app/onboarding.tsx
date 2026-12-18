'use client';
import { ArrowRight, Check, FileSpreadsheet, Link2, Radar, Sparkles, TrafficCone, UploadCloud, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { Button, buttonClass } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import type { OnboardingStep } from '@/lib/session';
import { setOnboardingCompleted } from '@/app/(app)/perfil/actions';

export const openUpload = () => window.dispatchEvent(new Event('th:open-upload'));

function StepAction({ step }: { step: OnboardingStep }) {
  if (step.done) return <span className="text-xs font-semibold text-emerald-600">Concluído</span>;
  if (step.action === 'upload')
    return (
      <Button size="sm" onClick={openUpload}>
        <UploadCloud className="h-3.5 w-3.5" /> {step.cta}
      </Button>
    );
  if (!step.href) return <span className="text-xs text-slate-400">Depois do passo anterior</span>;
  return (
    <Link href={step.href} className={buttonClass('brand', 'sm')}>
      {step.cta} <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}

export function OnboardingChecklist({ steps, doneCount, compact = false }: { steps: OnboardingStep[]; doneCount: number; compact?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const pct = Math.round((doneCount / steps.length) * 100);
  const readyToFinish = steps.filter((s) => s.id === 'cliente' || s.id === 'upload').every((s) => s.done);

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:px-6">
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Sparkles className="h-4 w-4 text-[var(--brand)]" /> Primeiros passos no TributoHub
          </p>
          <p className="mt-0.5 text-xs text-slate-500">{doneCount} de {steps.length} etapas concluídas</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="h-2 w-40 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-[var(--brand)] transition-all" style={{ width: `${pct}%` }} />
          </div>
          {compact && (
            <Link href="/primeiros-passos" className="text-xs font-semibold whitespace-nowrap text-slate-600 underline">Ver guia completo</Link>
          )}
        </div>
      </div>
      <ol className="divide-y divide-slate-100">
        {steps.map((s, i) => (
          <li key={s.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:px-6">
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${s.done ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
              {s.done ? <Check className="h-4 w-4" /> : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-semibold ${s.done ? 'text-slate-500 line-through' : 'text-slate-900'}`}>{s.title}</p>
              {!compact && <p className="mt-0.5 text-xs text-slate-500">{s.description}</p>}
            </div>
            <StepAction step={s} />
          </li>
        ))}
      </ol>
      {readyToFinish && !steps[3]!.done && (
        <div className="flex flex-col justify-between gap-3 border-t border-slate-100 bg-emerald-50/60 p-5 sm:flex-row sm:items-center sm:px-6">
          <p className="text-sm text-emerald-800">Tudo pronto! Depois de enviar o resultado ao cliente, conclua o tutorial.</p>
          <Button
            variant="whatsapp"
            size="sm"
            disabled={pending}
            onClick={() => start(async () => { await setOnboardingCompleted(true); router.refresh(); })}
          >
            <Check className="h-3.5 w-3.5" /> Concluir tutorial
          </Button>
        </div>
      )}
    </div>
  );
}

const SLIDES = [
  {
    icon: Sparkles,
    title: 'Bem-vindo ao TributoHub',
    text: 'Em poucos minutos você audita os XMLs dos seus clientes para a Reforma Tributária (IBS e CBS) e entrega a correção pronta.',
  },
  {
    icon: TrafficCone,
    title: 'Cada cliente ganha um semáforo',
    text: 'Verde, amarelo ou vermelho, com um índice de 0 a 100. Quem precisa de ajuste urgente fica sempre no topo do dashboard.',
  },
  {
    icon: FileSpreadsheet,
    title: 'A correção vem pronta',
    text: 'Planilha De-Para com o código certo de cada produto e uma mensagem de WhatsApp sem juridiquês para o empresário.',
  },
  {
    icon: Radar,
    title: 'E vira receita para o escritório',
    text: 'O Radar B2B mostra quais clientes do Simples vendem para empresas: uma conversa de consultoria pronta, com PDF da sua marca.',
  },
  {
    icon: Link2,
    title: 'O cliente acompanha sozinho',
    text: 'Um link mágico, sem senha, mostra o status da empresa e a planilha para o suporte do sistema dele. Vamos configurar?',
  },
];

export function WelcomeTour({ show }: { show: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!show) return;
    try {
      if (localStorage.getItem('th_welcome_seen')) return;
    } catch {}
    setOpen(true);
  }, [show]);
  const close = () => {
    try { localStorage.setItem('th_welcome_seen', '1'); } catch {}
    setOpen(false);
  };
  const s = SLIDES[i]!;
  const last = i === SLIDES.length - 1;
  return (
    <Modal open={open} onClose={close} title={<span className="text-sm text-slate-500">Primeiro acesso · {i + 1} de {SLIDES.length}</span>} className="max-w-md">
      <div className="space-y-5 p-6 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--brand)] text-white">
          <s.icon className="h-7 w-7" />
        </div>
        <div>
          <p className="text-lg font-bold text-slate-900">{s.title}</p>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.text}</p>
        </div>
        <div className="flex justify-center gap-1.5" aria-hidden="true">
          {SLIDES.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? 'w-6 bg-[var(--brand)]' : 'w-1.5 bg-slate-200'}`} />)}
        </div>
        <div className="flex items-center justify-between gap-3">
          <button onClick={close} className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800">
            <X className="h-3.5 w-3.5" /> Pular
          </button>
          <div className="flex gap-2">
            {i > 0 && <Button variant="outline" size="sm" onClick={() => setI(i - 1)}>Voltar</Button>}
            {last ? (
              <Button size="sm" onClick={() => { close(); router.push('/primeiros-passos'); }}>Começar agora <ArrowRight className="h-3.5 w-3.5" /></Button>
            ) : (
              <Button size="sm" onClick={() => setI(i + 1)}>Próximo <ArrowRight className="h-3.5 w-3.5" /></Button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
