/**
 * O link do cliente leva só o que a página mostra: escritório, empresa, mês e alíquotas.
 * Não vai receita nem folha. Quem abre o link vê o mesmo que está na nota.
 */
import type { Mes } from './calculo';
import { ATIVIDADES, type CodigoAtividade } from './extrato';

export interface PaginaCredito {
  escritorio: string;
  cor: string;
  zap: string;
  empresa: string;
  cnpj: string;
  mes: Mes;
  porFora: boolean;
  previa: boolean;
  linhas: { codigo: CodigoAtividade; cbs: number; ibs: number | null }[];
}

const limpo = (s: string, max: number) => s.replace(/[~\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function codificar(p: PaginaCredito): string {
  const partes = [
    '1',
    limpo(p.escritorio, 70),
    p.cor.replace('#', ''),
    p.zap.replace(/\D/g, '').slice(0, 13),
    limpo(p.empresa, 80),
    p.cnpj.replace(/[^0-9A-Z]/g, '').slice(0, 14),
    p.mes.slice(2).replace('-', ''),
    `${p.porFora ? 'f' : ''}${p.previa ? 'p' : ''}`,
    ...p.linhas.slice(0, 4).map((l) => [l.codigo, Math.round(l.cbs * 1e4), l.ibs === null ? '' : Math.round(l.ibs * 1e4)].join(',')),
  ];
  const bytes = new TextEncoder().encode(partes.join('~'));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodificar(codigo: string): PaginaCredito | null {
  if (!/^[A-Za-z0-9_-]{20,700}$/.test(codigo)) return null;
  try {
    const bin = atob(codigo.replace(/-/g, '+').replace(/_/g, '/'));
    const texto = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    const [v, escritorio, cor, zap, empresa, cnpj, mm, marcas, ...ls] = texto.split('~');
    if (v !== '1' || !empresa || !/^\d{4}$/.test(mm ?? '') || !/^[0-9a-f]{6}$/i.test(cor ?? '')) return null;
    const mes = `20${mm!.slice(0, 2)}-${mm!.slice(2)}`;
    const m = Number(mm!.slice(2));
    if (m < 1 || m > 12) return null;
    const linhas = ls.slice(0, 4).map((l) => {
      const [c, cbs, ibs] = l.split(',');
      return { codigo: c as CodigoAtividade, cbs: Number(cbs) / 1e4, ibs: ibs ? Number(ibs) / 1e4 : null };
    });
    if (!linhas.length || linhas.some((l) => !(l.codigo in ATIVIDADES) || !(l.cbs >= 0 && l.cbs < 30) || (l.ibs !== null && !(l.ibs >= 0 && l.ibs < 30)))) return null;
    return {
      escritorio: limpo(escritorio ?? '', 70),
      cor: `#${cor}`,
      zap: (zap ?? '').replace(/\D/g, ''),
      empresa: limpo(empresa, 80),
      cnpj: cnpj ?? '',
      mes,
      porFora: (marcas ?? '').includes('f'),
      previa: (marcas ?? '').includes('p'),
      linhas,
    };
  } catch {
    return null;
  }
}
