import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PaginaCredito } from '@/components/aliquota/pagina-credito';
import { mesCurto } from '@/lib/aliquota/calculo';
import { decodificar } from '@/lib/aliquota/codigo';
import { artigo } from '@/lib/artigo';
import { origemDoSite } from '@/lib/origem';

type Props = { params: Promise<{ codigo: string }>; searchParams: Promise<{ via?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { codigo } = await params;
  const d = decodificar(codigo);
  if (!d) return { title: 'Página não encontrada', robots: { index: false } };
  const titulo = `${d.empresa}: CBS e IBS das notas de ${mesCurto(d.mes)}`;
  const descricao = `O número para quem emite a nota e o crédito para quem compra.${d.escritorio ? ` Feito ${artigo(d.escritorio, 'pela', 'pelo')} ${d.escritorio}.` : ''}`;
  return { title: titulo, description: descricao, robots: { index: false, follow: false }, openGraph: { title: titulo, description: descricao, locale: 'pt_BR', type: 'website', images: [{ url: `${await origemDoSite()}/og/credito?k=${codigo}`, width: 1200, height: 630 }] }, twitter: { card: 'summary_large_image' } };
}

export default async function Pagina({ params, searchParams }: Props) {
  const [{ codigo }, { via }] = await Promise.all([params, searchParams]);
  const d = decodificar(codigo);
  if (!d) notFound();
  return <PaginaCredito dados={d} link={`${await origemDoSite()}/credito/${codigo}`} via={via === '2' || (d.porFora && via !== '1') ? 'compra' : 'emite'} />;
}
