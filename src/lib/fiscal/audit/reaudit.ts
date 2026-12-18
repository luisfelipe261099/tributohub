/**
 * Reauditoria sem XML: quando uma regra muda, revalidamos os itens já gravados
 * (temos NCM/NBS, CST e cClassTrib encontrados de cada item).
 */
import type { AuditCheck, DocType, ItemFinding, Severity, TaxRule } from '../types';
import { RuleIndex, Validator } from './validate';

export interface StoredItem {
  id: string;
  client_id: string;
  doc_type: DocType;
  item_code: string | null;
  description: string | null;
  ncm: string | null;
  nbs: string | null;
  cfop: string | null;
  total_value: number;
  found_cst: string | null;
  found_cclasstrib: string | null;
  suggested_cclasstrib: string | null;
  rule_id: string | null;
  severity: Severity;
  check_codes: string[];
}

export interface ItemChange {
  id: string;
  client_id: string;
  before: Severity;
  finding: ItemFinding;
}

export function revalidate(items: StoredItem[], rules: TaxRule[], checks: AuditCheck[]): ItemChange[] {
  const validator = new Validator(new RuleIndex(rules), checks);
  const changes: ItemChange[] = [];
  for (const it of items) {
    const groupMissing = it.check_codes.includes('IBSCBS_MISSING');
    const finding = validator.validateItem(
      {
        itemNumber: 0,
        itemCode: it.item_code,
        description: it.description,
        ncm: it.ncm,
        nbs: it.nbs,
        cfop: it.cfop,
        totalValue: Number(it.total_value) || 0,
        ibscbs: groupMissing ? null : { cst: it.found_cst, cClassTrib: it.found_cclasstrib },
      },
      it.doc_type,
      // O catálogo do cliente não fica salvo: mantemos o apontamento que já existia
      it.check_codes.includes('NCM_CATALOG_DIVERGENT') ? '\u0000' : null,
    );
    const same =
      finding.severity === it.severity &&
      finding.suggestedCClassTrib === it.suggested_cclasstrib &&
      finding.ruleId === it.rule_id &&
      finding.checkCodes.join() === it.check_codes.join();
    if (!same) changes.push({ id: it.id, client_id: it.client_id, before: it.severity, finding });
  }
  return changes;
}

/** Resumo por cliente: quantos itens pioraram e quantos melhoraram. */
export function summarizeChanges(changes: ItemChange[]) {
  const rank: Record<Severity, number> = { ok: 0, atencao: 1, critico: 2 };
  const byClient = new Map<string, { worse: number; better: number; changed: number }>();
  for (const c of changes) {
    const s = byClient.get(c.client_id) ?? { worse: 0, better: 0, changed: 0 };
    s.changed++;
    if (rank[c.finding.severity] > rank[c.before]) s.worse++;
    else if (rank[c.finding.severity] < rank[c.before]) s.better++;
    byClient.set(c.client_id, s);
  }
  return byClient;
}
