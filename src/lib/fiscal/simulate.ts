/**
 * Simulador de impacto da Reforma Tributária (IBS/CBS) por cliente — 2026 a 2033.
 *
 * É uma ESTIMATIVA: todas as premissas ficam visíveis e editáveis na tela.
 * Referências usadas nos valores padrão:
 *  - Início da cobrança: 1º/3/2027 (acordo homologado no STF em 21/12/2026). Janeiro e fevereiro seguem com PIS/Cofins.
 *  - CBS 2027: alíquota de referência 10,5% (Resolução do Senado nº 61/2026), menos 0,1 p.p. em 2027–2028.
 *  - IBS 2027–2028: 0,1%. IBS cheio estimado em 18,7% (Resolução CGIBS nº 14/2026, fins metodológicos).
 *  - Transição: PIS/Cofins acabam em 2027; ICMS/ISS caem para 90/80/70/60% em 2029–2032 e acabam em 2033;
 *    IBS sobe na mesma proporção (10/20/30/40% e 100% em 2033).
 *  - Simples por fora: só sai do DAS a parcela de CBS/IBS do ano. O ICMS/ISS continua no DAS até virar IBS.
 *  - Reduções: 60% (Anexos da LC 214/2025), 30% (profissões regulamentadas), alíquota zero (cesta básica).
 */
import { aliquotaSimples, ANEXO_KEYS, parcelaIbsCbs, type Anexo, type DasSimples } from './simples';
import type { TaxRegime } from './types';

export const SIM_YEARS = [2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033] as const;

export interface RateMix {
  integral: number;
  reducao_60: number;
  reducao_30: number;
  zero: number;
}

export interface SimPremises {
  /** Faturamento anual (R$) */
  annualRevenue: number;
  /** Parte do faturamento vendida para empresas (0–1) */
  b2bShare: number;
  /** Composição do faturamento por tipo de alíquota (soma 1) */
  mix: RateMix;
  /** Compras que dão crédito, em % do faturamento (0–1) */
  purchasesShare: number;
  /** Regime normal: carga atual de PIS/Cofins sobre o faturamento (0–1), já líquida de créditos */
  pisCofinsRate: number;
  /** Regime normal: carga atual de ICMS/ISS sobre o faturamento (0–1), já líquida de créditos */
  icmsIssRate: number;
  /** Simples: anexo da atividade principal */
  anexo: Anexo;
  /** Simples: alíquota efetiva do DAS informada à mão (0–1). null = calculada pela tabela do anexo */
  dasManual: number | null;
  /** Alíquota cheia de referência da CBS (0–1) */
  cbsRate: number;
  /** Alíquota cheia estimada do IBS (0–1) */
  ibsRate: number;
}

export interface YearRow {
  year: number;
  /** Tributos antigos que ainda existem no ano (R$) */
  oldTaxes: number;
  /** IBS + CBS a pagar, já descontados os créditos (R$) */
  newTaxes: number;
  total: number;
  /** Variação contra 2026 (R$) */
  delta: number;
  cbs: number;
  ibs: number;
}

export interface SimplesScenario {
  label: string;
  rows: YearRow[];
  /** Crédito de IBS/CBS que os clientes PJ recebem por ano, na mesma ordem de SIM_YEARS */
  credits: number[];
  /** O mesmo crédito num ano cheio com as regras de 2027 e 2028 (é o que vale para a próxima escolha) */
  creditNow: number;
  /** ... e com a reforma completa, em 2033 */
  credit2033: number;
}

export interface SimResult {
  regime: TaxRegime;
  /** Regime normal (Presumido/Real): uma linha por ano */
  rows: YearRow[];
  /** Simples: dois cenários comparados */
  simples?: { das: DasSimples; inside: SimplesScenario; outside: SimplesScenario; recommendation: string; aboveSublimit: boolean };
  baseline: number;
  /** Linha usada como destaque: 2033 no regime normal; 2028 no Simples (ano cheio das regras de 2027–2028) */
  focus: YearRow;
  /** Alíquota efetiva média ponderada pelo mix (0–1), com as alíquotas cheias */
  effectiveRate: number;
  headline: string;
}

/** Parte do ano já com CBS/IBS: em 2027 a cobrança começa em 1º de março. */
export function newTaxWeight(year: number): number {
  if (year < 2027) return 0;
  return year === 2027 ? 10 / 12 : 1;
}

/** Fatores da transição para cada ano. */
export function transition(year: number) {
  return {
    pisCofins: 1 - newTaxWeight(year),
    icmsIss: year <= 2028 ? 1 : year >= 2033 ? 0 : 1 - (year - 2028) * 0.1,
    cbsMinus: year === 2027 || year === 2028 ? 0.001 : 0,
    /** fração do IBS cheio cobrada no ano */
    ibsShare: year <= 2026 ? 0 : year <= 2028 ? -1 /* 0,1% fixo */ : year >= 2033 ? 1 : (year - 2028) * 0.1,
    newActive: year >= 2027,
  };
}

export function ratesForYear(p: Pick<SimPremises, 'cbsRate' | 'ibsRate'>, year: number) {
  const t = transition(year);
  if (!t.newActive) return { cbs: 0, ibs: 0 };
  const cbs = Math.max(0, p.cbsRate - t.cbsMinus);
  const ibs = t.ibsShare === -1 ? 0.001 : p.ibsRate * t.ibsShare;
  return { cbs, ibs };
}

/** Fator de redução médio: integral 1, redução 60% → 0,4, redução 30% → 0,7, zero → 0. */
export function mixFactor(mix: RateMix): number {
  const sum = mix.integral + mix.reducao_60 + mix.reducao_30 + mix.zero;
  if (sum <= 0) return 1;
  return (mix.integral + mix.reducao_60 * 0.4 + mix.reducao_30 * 0.7) / sum;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function regularYear(p: SimPremises, year: number, baseline: number): YearRow {
  const t = transition(year);
  const { cbs, ibs } = ratesForYear(p, year);
  const f = mixFactor(p.mix);
  const rev = p.annualRevenue;
  const oldTaxes = rev * (p.pisCofinsRate * t.pisCofins + p.icmsIssRate * t.icmsIss);
  // Débito sobre vendas (com reduções) menos crédito das compras (premissa: compras tributadas integralmente)
  const debitCbs = rev * f * cbs;
  const debitIbs = rev * f * ibs;
  const creditCbs = rev * p.purchasesShare * cbs;
  const creditIbs = rev * p.purchasesShare * ibs;
  const w = newTaxWeight(year);
  const cbsNet = Math.max(0, debitCbs - creditCbs) * w;
  const ibsNet = Math.max(0, debitIbs - creditIbs) * w;
  const total = oldTaxes + cbsNet + ibsNet;
  return { year, oldTaxes: r2(oldTaxes), newTaxes: r2(cbsNet + ibsNet), total: r2(total), delta: r2(total - baseline), cbs: r2(cbsNet), ibs: r2(ibsNet) };
}

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

export function simulate(regime: TaxRegime, p: SimPremises): SimResult {
  const f = mixFactor(p.mix);
  const effectiveRate = f * (p.cbsRate + p.ibsRate);
  const isSimples = regime === 'simples_nacional' || regime === 'mei';

  if (!isSimples) {
    const baseline = p.annualRevenue * (p.pisCofinsRate + p.icmsIssRate);
    const rows = SIM_YEARS.map((y) => regularYear(p, y, baseline));
    const last = rows[rows.length - 1]!;
    const pct = baseline > 0 ? (last.delta / baseline) * 100 : 0;
    const headline =
      Math.abs(pct) < 3
        ? `Carga praticamente estável em 2033 (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%).`
        : last.delta > 0
          ? `Pode pagar cerca de ${brl(last.delta)} a mais por ano em 2033 (+${pct.toFixed(1)}%).`
          : `Pode pagar cerca de ${brl(-last.delta)} a menos por ano em 2033 (${pct.toFixed(1)}%).`;
    return { regime, rows, baseline: r2(baseline), focus: last, effectiveRate, headline };
  }

  // Simples Nacional: o DAS continua; a pergunta é se vale recolher IBS/CBS por fora.
  const das = dasOf(p);
  const rev = p.annualRevenue;
  const dasValue = rev * das.efetiva;
  const b2bRev = rev * p.b2bShare;
  const isMei = regime === 'mei';

  const insideRows = SIM_YEARS.map((year): YearRow => ({ year, oldTaxes: r2(dasValue), newTaxes: 0, total: r2(dasValue), delta: 0, cbs: 0, ibs: 0 }));
  // Ficando no DAS, o comprador PJ só aproveita o IBS/CBS embutido na guia. MEI não gera crédito.
  const insideCredit = (year: number) => (isMei ? 0 : b2bRev * das.efetiva * parcelaIbsCbs(das, year));

  const outsideRows = SIM_YEARS.map((year): YearRow => {
    const w = newTaxWeight(year);
    const { cbs, ibs } = ratesForYear(p, year);
    const cbsNet = Math.max(0, rev * f * cbs - rev * p.purchasesShare * cbs) * w;
    const ibsNet = Math.max(0, rev * f * ibs - rev * p.purchasesShare * ibs) * w;
    const oldTaxes = dasValue * (1 - parcelaIbsCbs(das, year) * w); // só a parcela de CBS/IBS do ano sai do DAS
    const total = oldTaxes + cbsNet + ibsNet;
    return { year, oldTaxes: r2(oldTaxes), newTaxes: r2(cbsNet + ibsNet), total: r2(total), delta: r2(total - dasValue), cbs: r2(cbsNet), ibs: r2(ibsNet) };
  });
  const outsideCredit = (year: number) => {
    const { cbs, ibs } = ratesForYear(p, year);
    return b2bRev * f * (cbs + ibs);
  };
  const scenario = (label: string, rows: YearRow[], credit: (y: number) => number): SimplesScenario => ({
    label,
    rows,
    credits: SIM_YEARS.map((y) => r2(credit(y) * newTaxWeight(y))),
    creditNow: r2(credit(2028)),
    credit2033: r2(credit(2033)),
  });

  // A escolha vale por semestre: a recomendação olha as regras de 2027–2028, não as de 2033.
  const focus = outsideRows.find((r) => r.year === 2028)!;
  const extraCost = focus.delta;
  const creditGain = outsideCredit(2028) - insideCredit(2028);
  let recommendation: string;
  if (isMei) {
    recommendation = 'MEI não gera crédito de IBS/CBS para quem compra. Se vende para empresas, compare com virar ME no Simples.';
  } else if (p.b2bShare < 0.2) {
    recommendation = 'Vende pouco para empresas: ficar 100% no Simples tende a ser melhor em 2027 e 2028. O crédito extra não compensa o custo.';
  } else if (extraCost <= 0) {
    recommendation = `Recolher IBS/CBS por fora pode custar ${brl(-extraCost)} a menos por ano em 2027 e 2028, e ainda dá ${brl(creditGain)} a mais de crédito aos clientes PJ.`;
  } else if (creditGain > extraCost) {
    recommendation = `Vale estudar recolher IBS/CBS por fora: em 2027 e 2028 os clientes PJ ganham ${brl(creditGain)} a mais de crédito por ano, contra ${brl(extraCost)} de custo extra. Isso vira argumento de preço.`;
  } else {
    recommendation = `Ficar no Simples parece melhor em 2027 e 2028: recolher por fora custaria ${brl(extraCost)} a mais por ano e daria ${brl(creditGain)} de crédito extra aos clientes PJ.`;
  }

  return {
    regime,
    rows: insideRows,
    simples: {
      das,
      inside: scenario('Ficar 100% no Simples', insideRows, insideCredit),
      outside: scenario('IBS/CBS por fora do Simples', outsideRows, outsideCredit),
      recommendation,
      aboveSublimit: rev > 3_600_000,
    },
    baseline: r2(dasValue),
    focus,
    effectiveRate,
    headline: recommendation,
  };
}

/** DAS efetivo: tabela do anexo pela receita de 12 meses, ou o valor informado pelo escritório. */
export function dasOf(p: Pick<SimPremises, 'anexo' | 'annualRevenue' | 'dasManual'>): DasSimples {
  const t = aliquotaSimples(p.anexo, p.annualRevenue);
  return p.dasManual === null ? t : { ...t, efetiva: p.dasManual };
}

/** Premissas padrão por regime (o escritório ajusta com os números reais). */
export function defaultPremises(regime: TaxRegime): SimPremises {
  const base = {
    annualRevenue: 0,
    b2bShare: 0,
    mix: { integral: 1, reducao_60: 0, reducao_30: 0, zero: 0 },
    cbsRate: 0.105,
    ibsRate: 0.187,
    anexo: 'I' as Anexo,
    dasManual: null,
  };
  if (regime === 'lucro_real') return { ...base, purchasesShare: 0.45, pisCofinsRate: 0.045, icmsIssRate: 0.07 };
  if (regime === 'lucro_presumido') return { ...base, purchasesShare: 0.4, pisCofinsRate: 0.0365, icmsIssRate: 0.07 };
  return { ...base, purchasesShare: 0.4, pisCofinsRate: 0, icmsIssRate: 0 };
}

/** Junta premissas salvas (parciais) com os padrões, garantindo números válidos. */
export function mergePremises(regime: TaxRegime, derived: Partial<SimPremises>, saved: unknown): SimPremises {
  const d = { ...defaultPremises(regime), ...derived };
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  const n = (k: keyof SimPremises, min: number, max: number) => {
    const v = Number(s[k]);
    return Number.isFinite(v) && v >= min && v <= max ? v : (d[k] as number);
  };
  const sm = (s.mix && typeof s.mix === 'object' ? s.mix : {}) as Record<string, unknown>;
  const mn = (k: keyof RateMix) => {
    const v = Number(sm[k]);
    return Number.isFinite(v) && v >= 0 && v <= 1 ? v : d.mix[k];
  };
  return {
    annualRevenue: n('annualRevenue', 0, 1e12),
    b2bShare: n('b2bShare', 0, 1),
    mix: { integral: mn('integral'), reducao_60: mn('reducao_60'), reducao_30: mn('reducao_30'), zero: mn('zero') },
    purchasesShare: n('purchasesShare', 0, 1),
    pisCofinsRate: n('pisCofinsRate', 0, 0.5),
    icmsIssRate: n('icmsIssRate', 0, 0.5),
    anexo: ANEXO_KEYS.includes(s.anexo as Anexo) ? (s.anexo as Anexo) : d.anexo,
    dasManual: typeof s.dasManual === 'number' && s.dasManual > 0 && s.dasManual <= 0.5 ? s.dasManual : null,
    cbsRate: n('cbsRate', 0, 0.5),
    ibsRate: n('ibsRate', 0, 0.5),
  };
}

/** Converte o rate_type das regras para o grupo do mix. */
export function mixKey(rateType: string | null | undefined): keyof RateMix {
  if (rateType === 'reducao_60') return 'reducao_60';
  if (rateType === 'reducao_30') return 'reducao_30';
  if (rateType === 'aliquota_zero' || rateType === 'isencao') return 'zero';
  return 'integral';
}

/** Fator para levar o faturamento do período dos XMLs para 12 meses. */
export function annualizeFactor(minDate: string | null, maxDate: string | null): number {
  if (!minDate || !maxDate) return 12;
  const days = (Date.parse(maxDate) - Date.parse(minDate)) / 86400000 + 1;
  if (!Number.isFinite(days) || days <= 0) return 12;
  if (days < 28) return 12; // período curto: tratamos como 1 mês
  return Math.min(12, 365 / days);
}

// ---------------------------------------------------------------------------
// Fornecedores: quanto crédito o cliente (regime normal) perde comprando de quem é do Simples
// ---------------------------------------------------------------------------
export interface SupplierInput {
  cnpj: string;
  name: string | null;
  crt: string | null;
  purchases: number;
}

export interface SupplierRow extends SupplierInput {
  regime: 'simples' | 'normal' | 'mei' | 'desconhecido';
  creditFull: number;
  creditActual: number;
  lostCredit: number;
}

export function supplierRegime(crt: string | null): SupplierRow['regime'] {
  if (crt === '1') return 'simples';
  if (crt === '4') return 'mei';
  if (crt === '2' || crt === '3') return 'normal';
  return 'desconhecido';
}

/** Crédito típico de quem compra do Simples: comércio com R$ 1 milhão de receita em 12 meses (~1,3% em 2027–2028). */
export function typicalSimplesCredit(year = 2028): number {
  const d = aliquotaSimples('I', 1_000_000);
  return d.efetiva * parcelaIbsCbs(d, year);
}

/** Valores já anualizados pelo fator informado. Por padrão usa um ano cheio com as regras de 2027 e 2028. */
export function analyzeSuppliers(list: SupplierInput[], p: Pick<SimPremises, 'cbsRate' | 'ibsRate'>, factor = 1, year = 2028) {
  const rates = ratesForYear(p, year);
  const full = rates.cbs + rates.ibs;
  const simplesCredit = typicalSimplesCredit(year);
  const rows: SupplierRow[] = list.map((s) => {
    const regime = supplierRegime(s.crt);
    const purchases = s.purchases * factor;
    const creditFull = purchases * full;
    const creditActual = regime === 'normal' || regime === 'desconhecido' ? creditFull : regime === 'mei' ? 0 : purchases * simplesCredit;
    return { ...s, purchases: r2(purchases), regime, creditFull: r2(creditFull), creditActual: r2(creditActual), lostCredit: r2(creditFull - creditActual) };
  });
  rows.sort((a, b) => b.lostCredit - a.lostCredit || b.purchases - a.purchases);
  const totals = rows.reduce(
    (a, r) => ({ purchases: a.purchases + r.purchases, lost: a.lost + r.lostCredit, simplesPurchases: a.simplesPurchases + (r.regime === 'simples' || r.regime === 'mei' ? r.purchases : 0) }),
    { purchases: 0, lost: 0, simplesPurchases: 0 },
  );
  return { rows, totals: { purchases: r2(totals.purchases), lost: r2(totals.lost), simplesPurchases: r2(totals.simplesPurchases) } };
}
