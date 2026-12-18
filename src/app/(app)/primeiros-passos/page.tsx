import { FileSpreadsheet, LayoutDashboard, Link2, Palette, Radar } from 'lucide-react';
import { OnboardingChecklist } from '@/components/app/onboarding';
import { getOnboarding } from '@/lib/session';

const GUIDE = [
  { icon: LayoutDashboard, title: 'Dashboard Geral', text: 'Toda a carteira ordenada por urgência. Vermelho no topo, com score de 0 a 100 e % de vendas para empresas.' },
  { icon: FileSpreadsheet, title: 'Diagnóstico & Auto-Correção', text: 'Dentro de cada cliente: produto por produto, o cClassTrib encontrado e o sugerido. Baixe o CSV De-Para e copie a mensagem de WhatsApp.' },
  { icon: Radar, title: 'Radar Comercial B2B', text: 'Clientes do Simples com muita venda para PJ. Gere o PDF com sua marca e ofereça a revisão do regime (Simples Híbrido).' },
  { icon: Link2, title: 'Portal do Cliente', text: 'Link mágico sem senha. Você escolhe o que o empresário vê: planilha, códigos técnicos e valores.' },
  { icon: Palette, title: 'White-Label', text: 'Logo, cor e WhatsApp do escritório no portal e no PDF. O cliente vê a sua marca, não a nossa.' },
];

export default async function FirstStepsPage() {
  const { steps, doneCount, completed } = await getOnboarding();
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Primeiros passos</h1>
        <p className="mt-1 text-sm text-slate-500">
          {completed ? 'Tutorial concluído. Você pode rever o guia sempre que quiser.' : 'Siga as etapas abaixo para fazer a primeira auditoria. Cada uma é marcada sozinha quando você conclui.'}
        </p>
      </div>
      <OnboardingChecklist steps={steps} doneCount={doneCount} />
      <section>
        <h2 className="mb-4 text-sm font-semibold text-slate-900">Conheça cada parte do sistema</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {GUIDE.map((g) => (
            <div key={g.title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <g.icon className="h-5 w-5 text-[var(--brand)]" />
              <p className="mt-3 text-sm font-semibold text-slate-900">{g.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{g.text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
