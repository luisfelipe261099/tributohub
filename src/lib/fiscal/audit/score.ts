import type { Semaphore, TaxRegime } from '../types';

export interface ItemStats {
  total_items: number;
  ok_items: number;
  warn_items: number;
  crit_items: number;
  revenue_total: number;
  revenue_b2b: number;
  /** produtos distintos com pendência; se ausente, usa a contagem de itens */
  open_products?: number;
  crit_products?: number;
}

export interface ClientSummary {
  health_score: number | null;
  semaphore_status: Semaphore;
  b2b_revenue_percent: number | null;
  total_revenue: number;
  open_issues: number;
  critical_issues: number;
  b2b_opportunity: boolean;
}

/**
 * Score 0–100: itens críticos pesam 100%, itens de atenção pesam 35%.
 * Faixas: Verde >= 85 sem críticos | Amarelo >= 70 | Vermelho < 70 ou >= 10% de itens críticos.
 */
export function summarize(stats: ItemStats, regime: TaxRegime, b2bThreshold: number): ClientSummary {
  const total = Number(stats.total_items) || 0;
  const crit = Number(stats.crit_items) || 0;
  const warn = Number(stats.warn_items) || 0;
  const revenue = Number(stats.revenue_total) || 0;
  const b2b = Number(stats.revenue_b2b) || 0;

  const b2bPercent = revenue > 0 ? Math.round((b2b / revenue) * 10000) / 100 : null;
  const isSimples = regime === 'simples_nacional';

  if (total === 0) {
    return {
      health_score: null,
      semaphore_status: 'sem_dados',
      b2b_revenue_percent: b2bPercent,
      total_revenue: revenue,
      open_issues: 0,
      critical_issues: 0,
      b2b_opportunity: false,
    };
  }

  const penalty = (crit * 1 + warn * 0.35) / total;
  const score = Math.max(0, Math.min(100, Math.round(100 * (1 - penalty))));
  const critShare = crit / total;

  let semaphore: Semaphore;
  if (score < 70 || critShare >= 0.1) semaphore = 'vermelho';
  else if (score < 85 || crit > 0) semaphore = 'amarelo';
  else semaphore = 'verde';

  return {
    health_score: score,
    semaphore_status: semaphore,
    b2b_revenue_percent: b2bPercent,
    total_revenue: revenue,
    open_issues: stats.open_products !== undefined ? Number(stats.open_products) : crit + warn,
    critical_issues: stats.crit_products !== undefined ? Number(stats.crit_products) : crit,
    b2b_opportunity: isSimples && b2bPercent !== null && b2bPercent > b2bThreshold,
  };
}
