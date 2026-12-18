'use client';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';

interface Step {
  target?: string; // seletor CSS (data-tour); sem target = balão centralizado
  title: string;
  text: string;
}

const STEPS: Step[] = [
  { title: 'Bem-vindo ao TributoHub 👋', text: 'Vamos fazer um tour rápido (menos de 1 minuto) pelas partes principais do sistema. Você pode sair a qualquer momento.' },
  { target: '[data-tour="upload"]', title: 'Comece por aqui', text: 'Arraste o .zip com as NF-e/NFS-e do cliente. O sistema audita cada item para IBS, CBS e cClassTrib em segundos. Não tem XML à mão? Dentro dessa janela há um .zip de demonstração.' },
  { target: '[data-tour="nav-new-client"]', title: 'Cadastre seus clientes', text: 'CNPJ, razão social e regime tributário. Cada cliente ganha um diagnóstico próprio.' },
  { target: '[data-tour="kpis"]', title: 'Visão da carteira', text: 'Quantos clientes já foram auditados, quantos estão no vermelho e quantos têm oportunidade de consultoria.' },
  { target: '[data-tour="clients"]', title: 'Prioridade automática', text: 'A lista vem ordenada por urgência: vermelho no topo, com score de 0 a 100 e o percentual de vendas para empresas.' },
  { target: '[data-tour="open-diagnostic"]', title: 'O diagnóstico do cliente', text: 'Aqui dentro estão a planilha De-Para com o código certo de cada produto, a simulação de impacto 2027–2033 em PDF, a análise de fornecedores, a mensagem pronta para WhatsApp e o link do portal do cliente.' },
  { target: '[data-tour="nav-radar"]', title: 'Radar Comercial B2B', text: 'Clientes do Simples que vendem muito para empresas. Gere um PDF com a sua marca e ofereça a revisão do regime.' },
  { target: '[data-tour="nav-rules"]', title: 'Regras sempre atualizadas', text: 'Quando uma regra da Reforma muda, todos os clientes são reauditados sozinhos e o sino avisa quem foi afetado. Você também pode criar regras próprias.' },
  { target: '[data-tour="nav-whitelabel"]', title: 'A sua marca', text: 'Logo, cor e WhatsApp do escritório aparecem no portal do cliente e no PDF. O cliente vê a sua marca, não a nossa.' },
  { target: '[data-tour="help"]', title: 'Pronto!', text: 'Quando quiser rever este tour, é só clicar neste ícone. Bom trabalho!' },
];

const PAD = 8;

function visibleTarget(sel?: string): HTMLElement | null {
  if (!sel) return null;
  const el = document.querySelector<HTMLElement>(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? el : null;
}

export const startTour = () => window.dispatchEvent(new Event('th:start-tour'));

export function GuidedTour({ storageKey, autoStart }: { storageKey: string; autoStart: boolean }) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [i, setI] = useState(-1);
  const [rect, setRect] = useState<DOMRect | null>(null);

  const begin = useCallback(() => {
    // só os passos cujo elemento existe e está visível nesta tela/tamanho
    const avail = STEPS.filter((s) => !s.target || visibleTarget(s.target));
    setSteps(avail);
    setI(0);
  }, []);

  const finish = useCallback(() => {
    try { localStorage.setItem(storageKey, new Date().toISOString()); } catch {}
    setI(-1);
  }, [storageKey]);

  useEffect(() => {
    const onStart = () => begin();
    window.addEventListener('th:start-tour', onStart);
    let pending = false;
    try {
      pending = localStorage.getItem('th_tour_start') === '1';
      if (pending) localStorage.removeItem('th_tour_start');
    } catch {}
    let done = false;
    try { done = Boolean(localStorage.getItem(storageKey)); } catch {}
    const t = pending || (autoStart && !done) ? window.setTimeout(begin, 700) : undefined;
    return () => { window.removeEventListener('th:start-tour', onStart); if (t) clearTimeout(t); };
  }, [autoStart, begin, storageKey]);

  const step = i >= 0 ? steps[i] : undefined;

  useLayoutEffect(() => {
    if (!step) return;
    const el = visibleTarget(step.target);
    if (el) el.scrollIntoView({ block: 'center', behavior: 'auto' });
    const update = () => setRect(el ? el.getBoundingClientRect() : null);
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => { window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [step]);

  useEffect(() => {
    if (!step) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
      if (e.key === 'ArrowRight') setI((v) => (v < steps.length - 1 ? v + 1 : v));
      if (e.key === 'ArrowLeft') setI((v) => Math.max(0, v - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, steps.length, finish]);

  if (!step) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const W = Math.min(340, vw - 24);
  let tip: React.CSSProperties;
  if (!rect) {
    tip = { left: (vw - W) / 2, top: vh / 2 - 110, width: W };
  } else {
    const below = vh - rect.bottom > 200;
    const right = vw - rect.right > W + 24 && rect.height > 160;
    if (right) tip = { left: rect.right + PAD + 12, top: Math.max(12, Math.min(rect.top, vh - 230)), width: W };
    else if (below) tip = { left: Math.max(12, Math.min(rect.left, vw - W - 12)), top: rect.bottom + PAD + 12, width: W };
    else tip = { left: Math.max(12, Math.min(rect.left, vw - W - 12)), top: Math.max(12, rect.top - PAD - 12 - 200), width: W };
  }
  const last = i === steps.length - 1;

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label={step.title}>
      {/* fundo escurecido com recorte no elemento destacado */}
      {rect ? (
        <div
          className="pointer-events-none fixed rounded-xl transition-all duration-300 ease-out"
          style={{
            left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2,
            boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.62)', outline: '2px solid rgba(255,255,255,0.9)',
          }}
        />
      ) : (
        <div className="fixed inset-0 bg-slate-900/60" />
      )}
      {/* bloqueia cliques fora do balão */}
      <div className="fixed inset-0" onClick={(e) => e.stopPropagation()} />
      <div className="fixed rounded-2xl bg-white p-5 shadow-2xl transition-all duration-300 ease-out" style={tip}>
        <div className="flex items-start justify-between gap-3">
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">Tour · {i + 1} de {steps.length}</p>
          <button onClick={finish} aria-label="Fechar tour" className="-mt-1 -mr-1 cursor-pointer rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1 text-base font-bold text-slate-900">{step.title}</p>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{step.text}</p>
        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="flex gap-1" aria-hidden="true">
            {steps.map((_, k) => <span key={k} className={`h-1.5 rounded-full ${k === i ? 'w-5 bg-[var(--brand)]' : 'w-1.5 bg-slate-200'}`} />)}
          </div>
          <div className="flex gap-2">
            {i > 0 && (
              <button onClick={() => setI(i - 1)} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <ArrowLeft className="h-3.5 w-3.5" /> Voltar
              </button>
            )}
            <button
              onClick={() => (last ? finish() : setI(i + 1))}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[var(--brand)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-95"
            >
              {last ? 'Concluir' : i === 0 ? 'Começar' : 'Próximo'} {!last && <ArrowRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
