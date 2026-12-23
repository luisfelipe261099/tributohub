import type { Metadata } from 'next';
import { Convite } from '@/components/aliquota/convite';
import { origemDoSite } from '@/lib/origem';

export const metadata: Metadata = { title: 'Página para um escritório de contabilidade', robots: { index: false, follow: false } };

export default async function Pagina() {
  return <Convite origem={await origemDoSite()} />;
}
