import { DiagnosticClient } from './diagnostic-client';

export const metadata = {
  title: 'Diagnóstico grátis IBS/CBS — TributoHub',
  description: 'Envie os XMLs de um cliente e veja em segundos se as notas estão prontas para IBS e CBS em 2027.',
};

export default async function DiagnosticPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const clip = (v?: string) => (v ? v.slice(0, 160) : '');
  return (
    <DiagnosticClient
      welcome={sp.cadastro === 'ok' ? { nome: clip(sp.nome), escritorio: clip(sp.escritorio), email: clip(sp.email) } : null}
    />
  );
}
