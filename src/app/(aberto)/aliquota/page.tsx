import type { Metadata } from 'next';
import { Ferramenta } from '@/components/aliquota/ferramenta';
import { mesPadrao } from '@/lib/aliquota/calculo';
import { COR_PADRAO } from '@/lib/aliquota/escritorio';
import { origemDoSite } from '@/lib/origem';

const titulo = 'Alíquota de CBS e IBS de cada cliente do Simples, em um minuto';
const descricao = 'Escolha os extratos do PGDAS e receba o número que vai na nota de cada cliente, com a mensagem pronta para o WhatsApp. Grátis, sem cadastro.';

export async function generateMetadata(): Promise<Metadata> {
  const imagem = `${await origemDoSite()}/og/escritorio`;
  return { title: titulo, description: descricao, openGraph: { title: titulo, description: descricao, locale: 'pt_BR', type: 'website', images: [{ url: imagem, width: 1200, height: 630 }] }, twitter: { card: 'summary_large_image' } };
}

export default async function Pagina() {
  return <Ferramenta inicial={{ nome: '', cor: COR_PADRAO, zap: '' }} mesInicial={mesPadrao()} origem={await origemDoSite()} />;
}
