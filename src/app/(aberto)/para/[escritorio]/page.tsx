import type { Metadata } from 'next';
import { Ferramenta } from '@/components/aliquota/ferramenta';
import { mesPadrao, nomeMes } from '@/lib/aliquota/calculo';
import { corValida, doSlug, limparNome } from '@/lib/aliquota/escritorio';
import { origemDoSite } from '@/lib/origem';

type Props = { params: Promise<{ escritorio: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function dados({ params, searchParams }: Props) {
  const [{ escritorio }, q] = await Promise.all([params, searchParams]);
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
  let slug = escritorio;
  try {
    slug = decodeURIComponent(escritorio);
  } catch {}
  return { nome: limparNome(um(q.n)) || doSlug(limparNome(slug)), cor: corValida(um(q.c)), zap: um(q.w).replace(/\D/g, '').slice(0, 13) };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const e = await dados(props);
  const titulo = `${e.nome}: a alíquota de ${nomeMes(mesPadrao())} de cada cliente do Simples`;
  const descricao = 'Escolha os extratos do PGDAS e receba o número que vai na nota de cada cliente, com a sua marca. Grátis, sem cadastro.';
  const imagem = `${await origemDoSite()}/og/escritorio?n=${encodeURIComponent(e.nome)}&c=${e.cor.slice(1)}`;
  return { title: titulo, description: descricao, robots: { index: false, follow: false }, openGraph: { title: titulo, description: descricao, locale: 'pt_BR', type: 'website', images: [{ url: imagem, width: 1200, height: 630 }] }, twitter: { card: 'summary_large_image' } };
}

export default async function Pagina(props: Props) {
  const e = await dados(props);
  return <Ferramenta inicial={e} mesInicial={mesPadrao()} origem={await origemDoSite()} />;
}
