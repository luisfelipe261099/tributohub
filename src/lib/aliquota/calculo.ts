/**
 * Alíquota de CBS e IBS que a empresa do Simples informa na nota (grupo gTribSN: pCBSSN e pIBSSN).
 *
 * Fontes:
 *  - Tabelas de 2027 e 2028: LC 214/2025, Anexos XVIII a XXII (novos Anexos I a V da LC 123/2006).
 *  - Receita de 12 meses: doze meses antecedentes ao mês anterior ao da apuração (LC 123, art. 18, § 1º, na redação da LC 214).
 *  - Valor informado: alíquota efetiva × repartição da faixa (Resolução CGSN 140/2018, art. 58, §§ 4º e 5º).
 *  - Arredondamento: 4 casas, meio para o par, como na calculadora publicada pela Receita Federal.
 *
 * Em caso de divergência vale o PGDAS-D. Aqui a conta serve para adiantar o número.
 */
export type Anexo = 'I' | 'II' | 'III' | 'IV' | 'V';
export const ANEXOS_ORDEM: Anexo[] = ['I', 'II', 'III', 'IV', 'V'];

/** Percentuais em centésimos de ponto (4,00% = 400); valores em reais inteiros. */
interface Faixa {
  ate: number;
  nominal: number;
  deduzir: number;
  cbs: number;
  ibs: number;
}

const f = (ate: number, nominal: number, deduzir: number, cbs: number, ibs: number): Faixa => ({ ate, nominal, deduzir, cbs, ibs });

export const TABELA_2027: Record<Anexo, Faixa[]> = {
  I: [f(180_000, 400, 0, 1533, 17), f(360_000, 730, 5_940, 1533, 17), f(720_000, 950, 13_860, 1533, 17), f(1_800_000, 1070, 22_500, 1533, 17), f(3_600_000, 1430, 87_300, 1533, 17), f(4_800_000, 1890, 378_000, 3402, 0)],
  II: [f(180_000, 450, 0, 1385, 15), f(360_000, 780, 5_940, 1385, 15), f(720_000, 1000, 13_860, 1385, 15), f(1_800_000, 1120, 22_500, 1385, 15), f(3_600_000, 1470, 85_500, 1385, 15), f(4_800_000, 2990, 720_000, 2522, 0)],
  III: [f(180_000, 600, 0, 1543, 17), f(360_000, 1120, 9_360, 1691, 19), f(720_000, 1350, 17_640, 1642, 19), f(1_800_000, 1600, 35_640, 1642, 19), f(3_600_000, 2100, 125_640, 1543, 17), f(4_800_000, 3290, 648_000, 1929, 0)],
  IV: [f(180_000, 450, 0, 2126, 24), f(360_000, 900, 8_100, 2473, 27), f(720_000, 1020, 12_420, 2374, 26), f(1_800_000, 1400, 39_780, 2275, 25), f(3_600_000, 2200, 183_780, 2176, 24), f(4_800_000, 3290, 828_000, 2470, 0)],
  V: [f(180_000, 1550, 0, 1696, 19), f(360_000, 1800, 4_500, 1696, 19), f(720_000, 1950, 9_900, 1795, 20), f(1_800_000, 2050, 17_100, 1894, 21), f(3_600_000, 2300, 62_100, 1696, 19), f(4_800_000, 3040, 540_000, 1978, 0)],
};

/** 5ª faixa com ISS acima de 5%: o excedente vai para os tributos federais (nota dos Anexos III e IV). */
const TETO_ISS: Partial<Record<Anexo, { iss: number; cbs: number; ibs: number }>> = {
  III: { iss: 3350, cbs: 2320, ibs: 26 },
  IV: { iss: 4000, cbs: 3627, ibs: 40 },
};

export const SUBLIMITE = 3_600_000;
export const LIMITE = 4_800_000;
/** Regime regular em 2027 e 2028: CBS de referência (10,5%) menos 0,1 ponto; IBS de 0,1%. */
export const CHEIA = { cbs: 10.4, ibs: 0.1 };

export interface Aliquota {
  anexo: Anexo;
  /** 1 a 6 */
  faixa: number;
  /** em % */
  nominal: number;
  deduzir: number;
  /** alíquota efetiva do DAS, em % (sem arredondar) */
  efetiva: number;
  /** repartição usada, em % */
  parteCbs: number;
  parteIbs: number;
  /** em %, 4 casas: é o que vai na nota */
  pCBSSN: number;
  /** null na 6ª faixa: o IBS sai do DAS */
  pIBSSN: number | null;
  /** soma dos dois, em %: o crédito de quem compra */
  total: number;
  tetoIss: boolean;
  foraDoLimite: boolean;
}

/** Divide e arredonda para inteiro com meio para o par. */
function dividirPar(num: bigint, den: bigint): number {
  const q = num / den;
  const dobro = (num % den) * 2n;
  return Number(dobro > den || (dobro === den && q % 2n === 1n) ? q + 1n : q);
}

/** @param rbt12 receita de 12 meses em reais · @param comIss false para atividades do Anexo III sem ISS (ex.: locação de bens móveis) */
export function aliquotaDaNota(anexo: Anexo, rbt12: number, comIss = true): Aliquota {
  const faixas = TABELA_2027[anexo];
  const achou = faixas.findIndex((x) => rbt12 <= x.ate);
  const i = achou < 0 ? faixas.length - 1 : achou;
  const x = faixas[i]!;

  // contas exatas: receita em centavos, percentuais em 1/10.000
  const R = BigInt(Math.round(Math.max(0, rbt12) * 100));
  const num = R > 0n ? R * BigInt(x.nominal) - BigInt(x.deduzir) * 100n * 10_000n : BigInt(x.nominal);
  const den = R > 0n ? R * 10_000n : 10_000n;

  const teto = comIss && i === 4 ? TETO_ISS[anexo] : undefined;
  const estourou = teto !== undefined && num * BigInt(teto.iss) > 500n * den;
  // resultado em décimos de milésimo de ponto percentual: fração × repartição × 100 × 10.000
  const base = estourou ? num - (den * 500n) / 10_000n : num;
  const parteCbs = estourou ? teto!.cbs : x.cbs;
  const parteIbs = estourou ? teto!.ibs : x.ibs;
  const cbs = dividirPar(base * BigInt(parteCbs) * 100n, den);
  const ibs = parteIbs ? dividirPar(base * BigInt(parteIbs) * 100n, den) : null;

  return {
    anexo,
    faixa: i + 1,
    nominal: x.nominal / 100,
    deduzir: x.deduzir,
    efetiva: (Number(num) / Number(den)) * 100,
    parteCbs: parteCbs / 100,
    parteIbs: parteIbs / 100,
    pCBSSN: cbs / 10_000,
    pIBSSN: ibs === null ? null : ibs / 10_000,
    total: (cbs + (ibs ?? 0)) / 10_000,
    tetoIss: estourou,
    foraDoLimite: rbt12 > LIMITE,
  };
}

// ---------------------------------------------------------------------------
// Meses: 'AAAA-MM'
// ---------------------------------------------------------------------------
export type Mes = string;

export function somarMeses(mes: Mes, n: number): Mes {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const t = a * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/** Os 12 meses que formam a receita usada na nota do mês: terminam dois meses antes. */
export function janela(mes: Mes): Mes[] {
  return Array.from({ length: 12 }, (_, i) => somarMeses(mes, i - 13));
}

const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const nomeMes = (mes: Mes) => NOMES[Number(mes.slice(5)) - 1]!;
export const mesExtenso = (mes: Mes) => `${nomeMes(mes)} de ${mes.slice(0, 4)}`;
export const mesCurto = (mes: Mes) => `${nomeMes(mes).slice(0, 3)}/${mes.slice(0, 4)}`;

/** Primeiro mês útil para calcular: março de 2027, ou o mês seguinte ao de hoje. */
export function mesPadrao(hoje: Date = new Date()): Mes {
  const seguinte = somarMeses(`${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`, 1);
  return seguinte < '2027-03' ? '2027-03' : seguinte;
}

export interface Receita12 {
  valor: number;
  /** meses usados na soma */
  meses: Mes[];
  /** meses da janela oficial que ainda não temos */
  faltam: Mes[];
  previa: boolean;
  /** empresa com menos de 12 meses: média × 12 */
  inicio: boolean;
}

/** Soma a janela oficial do mês. Se faltar mês, usa os 12 mais recentes e marca como prévia. */
export function receitaDaJanela(mes: Mes, receitas: Record<Mes, number>, abertura?: Mes | null): Receita12 | null {
  const todos = Object.keys(receitas).sort();
  if (!todos.length) return null;
  const j = janela(mes);
  const vivos = abertura ? j.filter((m) => m >= abertura) : j;
  const faltam = vivos.filter((m) => !(m in receitas));
  let usados = vivos;
  if (faltam.length) usados = todos.filter((m) => m <= j[11]! && (!abertura || m >= abertura)).slice(-12);
  if (!usados.length) usados = todos.slice(-12);
  const soma = usados.reduce((a, m) => a + (receitas[m] ?? 0), 0);
  const inicio = usados.length < 12;
  return { valor: Math.round((inicio ? (soma / usados.length) * 12 : soma) * 100) / 100, meses: usados, faltam, previa: faltam.length > 0, inicio };
}
