/**
 * Tabelas do Simples Nacional (LC 123/2006, Anexos I a V) e a parcela de tributos sobre consumo dentro do DAS.
 *
 * pc = PIS + Cofins. A partir da cobrança da CBS (1º/3/2027), essa mesma fatia vira CBS + IBS
 *      (ex.: Anexo I: 12,74% + 2,76% = 15,50% → 15,33% de CBS + 0,17% de IBS — Resolução CGSN 196/2026).
 * Indústria: em 2027 a venda de produto próprio passa ao Anexo I; o II fica só para produto com IPI mantido (Resolução CGSN 190/2026).
 * ii = ICMS ou ISS. Migra para o IBS em 10/20/30/40% de 2029 a 2032 e por inteiro em 2033.
 */
export type Anexo = 'I' | 'II' | 'III' | 'IV' | 'V';

interface Faixa {
  ate: number;
  aliq: number;
  ded: number;
  pc: number;
  ii: number;
}

const F = (ate: number, aliq: number, ded: number, pc: number, ii: number): Faixa => ({ ate, aliq: aliq / 100, ded, pc: pc / 100, ii: ii / 100 });

export const ANEXOS: Record<Anexo, { nome: string; faixas: Faixa[] }> = {
  I: {
    nome: 'Comércio e indústria',
    faixas: [F(180e3, 4, 0, 15.5, 34), F(360e3, 7.3, 5940, 15.5, 34), F(720e3, 9.5, 13860, 15.5, 33.5), F(1.8e6, 10.7, 22500, 15.5, 33.5), F(3.6e6, 14.3, 87300, 15.5, 33.5), F(4.8e6, 19, 378000, 34.4, 0)],
  },
  II: {
    nome: 'Indústria com IPI mantido (Zona Franca)',
    faixas: [F(180e3, 4.5, 0, 14, 32), F(360e3, 7.8, 5940, 14, 32), F(720e3, 10, 13860, 14, 32), F(1.8e6, 11.2, 22500, 14, 32), F(3.6e6, 14.7, 85500, 14, 32), F(4.8e6, 30, 720000, 25.5, 0)],
  },
  III: {
    nome: 'Serviços em geral',
    faixas: [F(180e3, 6, 0, 15.6, 33.5), F(360e3, 11.2, 9360, 17.1, 32), F(720e3, 13.5, 17640, 16.6, 32.5), F(1.8e6, 16, 35640, 16.6, 32.5), F(3.6e6, 21, 125640, 15.6, 33.5), F(4.8e6, 33, 648000, 19.5, 0)],
  },
  IV: {
    nome: 'Obras, limpeza, vigilância, advocacia',
    faixas: [F(180e3, 4.5, 0, 21.5, 44.5), F(360e3, 9, 8100, 25, 40), F(720e3, 10.2, 12420, 24, 40), F(1.8e6, 14, 39780, 23, 40), F(3.6e6, 22, 183780, 22, 40), F(4.8e6, 33, 828000, 25, 0)],
  },
  V: {
    nome: 'Serviços intelectuais (Fator R baixo)',
    faixas: [F(180e3, 15.5, 0, 17.15, 14), F(360e3, 18, 4500, 17.15, 17), F(720e3, 19.5, 9900, 18.15, 19), F(1.8e6, 20.5, 17100, 19.15, 21), F(3.6e6, 23, 62100, 17.15, 23.5), F(4.8e6, 30.5, 540000, 20, 0)],
  },
};

export const ANEXO_KEYS = Object.keys(ANEXOS) as Anexo[];

export interface DasSimples {
  /** 1 a 6 */
  faixa: number;
  /** alíquota efetiva do DAS sobre a receita (0–1) */
  efetiva: number;
  /** fração do DAS que é PIS/Cofins hoje e CBS/IBS a partir de 1º/3/2027 */
  pc: number;
  /** fração do DAS que é ICMS/ISS */
  ii: number;
}

/** Alíquota efetiva e partilha para uma receita de 12 meses (RBT12). */
export function aliquotaSimples(anexo: Anexo, rbt12: number): DasSimples {
  const { faixas } = ANEXOS[anexo];
  const i = Math.max(0, faixas.findIndex((f) => rbt12 <= f.ate));
  const idx = rbt12 > faixas[faixas.length - 1]!.ate ? faixas.length - 1 : i;
  const f = faixas[idx]!;
  const efetiva = rbt12 > 0 ? (rbt12 * f.aliq - f.ded) / rbt12 : f.aliq;
  let { pc, ii } = f;
  // ISS tem teto de 5%: na 5ª faixa o excedente vai para os tributos federais, na proporção de cada um
  if (idx === 4 && anexo !== 'I' && anexo !== 'II' && efetiva * ii > 0.05) {
    const excedente = efetiva * ii - 0.05;
    pc = (efetiva * pc + excedente * (pc / (1 - ii))) / efetiva;
    ii = 0.05 / efetiva;
  }
  return { faixa: idx + 1, efetiva, pc, ii };
}

/** Quanto do ICMS/ISS já virou IBS no ano (0–1). */
export function faseIbs(year: number): number {
  if (year <= 2028) return 0;
  if (year >= 2033) return 1;
  return (year - 2028) * 0.1;
}

/** Fração do DAS que é CBS + IBS no ano: é o que sai do DAS no regime por fora e o que dá crédito ao comprador. */
export function parcelaIbsCbs(d: Pick<DasSimples, 'pc' | 'ii'>, year: number): number {
  return year < 2027 ? 0 : d.pc + d.ii * faseIbs(year);
}

/**
 * Próxima janela para escolher (ou não) recolher IBS/CBS por fora.
 * LC 123/2006: março, com efeito em julho; setembro, com efeito em janeiro do ano seguinte.
 */
export function proximaJanela(hoje: Date = new Date()): { inicio: string; fim: string; texto: string } {
  const iso = hoje.toISOString().slice(0, 10);
  const y = hoje.getUTCFullYear();
  const janelas = [y, y + 1].flatMap((a) => [
    { inicio: `${a}-03-01`, fim: `${a}-03-31`, texto: `1º a 31 de março de ${a}, com efeito em julho de ${a}` },
    { inicio: `${a}-09-01`, fim: `${a}-09-30`, texto: `1º a 30 de setembro de ${a}, com efeito em janeiro de ${a + 1}` },
  ]);
  return janelas.find((j) => j.fim >= iso)!;
}
