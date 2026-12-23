import { artigo } from '@/lib/artigo';
import { mesExtenso, nomeMes, type Mes } from './calculo';
import { pct, type Resultado } from './carteira';
import type { PaginaCredito } from './codigo';

const nomeCurto: Record<string, string> = { '01': 'Produtos', '03': 'Produtos com IPI', '05': 'Transporte', '07': 'Serviços', '08': 'Serviços', '09': 'Serviços', '10': 'Transporte', '11': 'Locação', '12': 'Obras', '13': 'Obras', '14': 'Serviços' };
export const rotuloCurto = (codigo: string) => nomeCurto[codigo] ?? 'Serviços';

export function paginaDoResultado(r: Resultado, mes: Mes, e: { nome: string; cor: string; zap: string }): PaginaCredito {
  return {
    escritorio: e.nome,
    cor: e.cor,
    zap: e.zap,
    empresa: r.cliente.nome,
    cnpj: r.cliente.cnpj ?? '',
    mes,
    porFora: r.cliente.porFora,
    previa: r.previa && !r.cliente.porFora,
    linhas: r.linhas.map((l) => ({ codigo: l.codigo, cbs: l.aliquota.pCBSSN, ibs: l.aliquota.pIBSSN })),
  };
}

/** Texto que o contador manda para o cliente. */
export function mensagemDoCliente(r: Resultado, mes: Mes, escritorio: string, link: string): string {
  const oi = escritorio ? `Olá! Aqui é ${artigo(escritorio, 'da', 'do')} ${escritorio}.` : 'Olá!';
  if (r.cliente.porFora)
    return `${oi}\n\nComo vocês recolhem CBS e IBS por fora do Simples, quem compra de vocês aproveita o crédito cheio: 10,5% em 2027 e 2028 nos itens sem redução.\n\nMontamos uma página para vocês mostrarem isso aos compradores:\n${link}`;
  const n = (v: number | null) => (v === null ? 'fora do DAS' : `${pct(v)}%`);
  const numeros =
    r.linhas.length === 1
      ? `CBS: ${n(r.linhas[0]!.aliquota.pCBSSN)}\nIBS: ${n(r.linhas[0]!.aliquota.pIBSSN)}`
      : r.linhas.map((l) => `${rotuloCurto(l.codigo)}: CBS ${n(l.aliquota.pCBSSN)} e IBS ${n(l.aliquota.pIBSSN)}`).join('\n');
  const aviso = r.previa ? `\n\nPor enquanto é uma prévia. O número final sai quando fecharmos ${nomeMes(r.receita.faltam[r.receita.faltam.length - 1] ?? mes)}.` : '';
  return `${oi}\n\nA nota de vocês passa a mostrar a alíquota de CBS e IBS do mês. A de ${mesExtenso(mes)} é:\n\n${numeros}\n\nPassem esses números para quem cuida do sistema de notas. Nesta página está o passo a passo e o que mandar para os compradores:\n${link}${aviso}`;
}
