/** Diagnóstico rápido (sem banco): usado na página pública de diagnóstico grátis. */
import { summarize } from './audit/score';
import type { AuditItemRow, EngineResult } from './engine';
import type { Semaphore } from './types';

export interface DiagnosticProduct {
  description: string;
  ncm: string;
  severity: 'atencao' | 'critico';
  simple_message: string;
  found: string;
  suggested: string;
  total_value: number;
}

export interface DiagnosticSummary {
  cnpj: string | null;
  files: { total: number; parsed: number; failed: number; ignored: number };
  items: number;
  products: number;
  productsWithIssues: number;
  criticalProducts: number;
  score: number | null;
  semaphore: Semaphore;
  revenue: number;
  b2bPercent: number | null;
  issues: DiagnosticProduct[];
}

/** CNPJ (raiz) que mais aparece como emitente: é a empresa analisada. */
export function guessCompanyCnpj(cnpjs: (string | null)[]): string | null {
  const count = new Map<string, { n: number; full: string }>();
  for (const c of cnpjs) {
    if (!c || c.length !== 14) continue;
    const k = c.slice(0, 8);
    const v = count.get(k) ?? { n: 0, full: c };
    v.n++;
    count.set(k, v);
  }
  let best: { n: number; full: string } | null = null;
  for (const v of count.values()) if (!best || v.n > best.n) best = v;
  return best?.full ?? null;
}

export function buildDiagnostic(result: EngineResult, totalFiles: number, cnpj: string | null): DiagnosticSummary {
  const sales = result.rows.filter((r) => r.direction === 'saida');
  const rows: AuditItemRow[] = sales.length ? sales : result.rows;
  const products = new Map<string, AuditItemRow[]>();
  for (const r of rows) {
    const k = `${r.item_code ?? ''}|${r.ncm ?? r.nbs ?? ''}|${r.found_cclasstrib ?? ''}`;
    products.set(k, [...(products.get(k) ?? []), r]);
  }
  const issues: DiagnosticProduct[] = [];
  let crit = 0;
  for (const list of products.values()) {
    const worst = list.find((r) => r.severity === 'critico') ?? list.find((r) => r.severity === 'atencao');
    if (!worst) continue;
    if (worst.severity === 'critico') crit++;
    issues.push({
      description: worst.description ?? 'Produto',
      ncm: worst.ncm ?? worst.nbs ?? '',
      severity: worst.severity as 'atencao' | 'critico',
      simple_message: worst.simple_message,
      found: worst.found_cclasstrib ?? '',
      suggested: worst.suggested_cclasstrib ?? '',
      total_value: Math.round(list.reduce((a, r) => a + r.total_value, 0) * 100) / 100,
    });
  }
  issues.sort((a, b) => (a.severity === b.severity ? b.total_value - a.total_value : a.severity === 'critico' ? -1 : 1));

  const revenueRows = rows.filter((r) => r.direction === 'saida' && r.is_revenue);
  const stats = {
    total_items: rows.length,
    ok_items: rows.filter((r) => r.severity === 'ok').length,
    warn_items: rows.filter((r) => r.severity === 'atencao').length,
    crit_items: rows.filter((r) => r.severity === 'critico').length,
    revenue_total: revenueRows.reduce((a, r) => a + r.total_value, 0),
    revenue_b2b: revenueRows.filter((r) => r.is_b2b).reduce((a, r) => a + r.total_value, 0),
    open_products: issues.length,
    crit_products: crit,
  };
  const s = summarize(stats, 'lucro_presumido', 100);
  return {
    cnpj,
    files: { total: totalFiles, parsed: result.parsedFiles, failed: result.failedFiles, ignored: result.ignoredFiles },
    items: rows.length,
    products: products.size,
    productsWithIssues: issues.length,
    criticalProducts: crit,
    score: s.health_score,
    semaphore: s.semaphore_status,
    revenue: Math.round(stats.revenue_total * 100) / 100,
    b2bPercent: s.b2b_revenue_percent,
    issues: issues.slice(0, 40),
  };
}
