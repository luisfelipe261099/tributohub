import { parseFiscalXml } from './xml/parse';
import { isRevenueCfop, RuleIndex, Validator } from './audit/validate';
import type { AuditCheck, ParsedDocument, TaxRule } from './types';
import type { XmlFile } from './ingest/unzip';

export interface AuditItemRow {
  doc_type: ParsedDocument['docType'];
  xml_key: string;
  item_number: number;
  issue_date: string | null;
  direction: 'saida' | 'entrada' | 'terceiros';
  emitter_cnpj: string | null;
  emitter_crt: string | null;
  emitter_name: string | null;
  recipient_doc: string | null;
  recipient_type: ParsedDocument['recipientType'];
  is_b2b: boolean;
  is_revenue: boolean;
  cfop: string | null;
  item_code: string | null;
  ncm: string | null;
  nbs: string | null;
  description: string | null;
  total_value: number;
  found_cst: string | null;
  found_cclasstrib: string | null;
  suggested_cclasstrib: string | null;
  rule_id: string | null;
  severity: 'ok' | 'atencao' | 'critico';
  check_codes: string[];
  issue_message: string;
  simple_message: string;
}

export interface EngineResult {
  rows: AuditItemRow[];
  parsedFiles: number;
  failedFiles: number;
  ignoredFiles: number;
  fileErrors: { file: string; error: string }[];
}

const root8 = (cnpj: string | null) => (cnpj ?? '').slice(0, 8);

/** Função pura: XMLs + regras do banco -> linhas de audit_items. */
export function runAudit(
  files: XmlFile[],
  clientCnpj: string,
  rules: TaxRule[],
  checks: AuditCheck[],
  catalog?: Map<string, string>,
): EngineResult {
  const validator = new Validator(new RuleIndex(rules), checks);
  const rows = new Map<string, AuditItemRow>();
  const fileErrors: { file: string; error: string }[] = [];
  let parsedFiles = 0;
  let failedFiles = 0;
  let ignoredFiles = 0;

  for (const f of files) {
    const res = parseFiscalXml(f.content);
    if (!res.ok) {
      if (res.ignored) ignoredFiles++;
      else {
        failedFiles++;
        fileErrors.push({ file: f.name, error: res.error });
      }
      continue;
    }
    parsedFiles++;
    const d = res.doc;
    const direction =
      root8(d.emitterCnpj) === root8(clientCnpj)
        ? 'saida'
        : root8(d.recipientDoc) === root8(clientCnpj) && d.recipientType === 'PJ'
          ? 'entrada'
          : 'terceiros';

    for (const it of d.items) {
      const finding = validator.validateItem(it, d.docType, it.itemCode ? catalog?.get(it.itemCode) : null);
      rows.set(`${d.key}#${it.itemNumber}`, {
        doc_type: d.docType,
        xml_key: d.key,
        item_number: it.itemNumber,
        issue_date: d.issueDate,
        direction,
        emitter_cnpj: d.emitterCnpj,
        emitter_crt: d.emitterCrt,
        emitter_name: d.emitterName,
        recipient_doc: d.recipientDoc,
        recipient_type: d.recipientType,
        is_b2b: d.recipientType === 'PJ',
        is_revenue: isRevenueCfop(it.cfop, d.docType),
        cfop: it.cfop,
        item_code: it.itemCode,
        ncm: it.ncm,
        nbs: it.nbs,
        description: it.description,
        total_value: it.totalValue,
        found_cst: it.ibscbs?.cst ?? null,
        found_cclasstrib: it.ibscbs?.cClassTrib ?? null,
        suggested_cclasstrib: finding.suggestedCClassTrib,
        rule_id: finding.ruleId,
        severity: finding.severity,
        check_codes: finding.checkCodes,
        issue_message: finding.issueMessage,
        simple_message: finding.simpleMessage,
      });
    }
  }

  return { rows: [...rows.values()], parsedFiles, failedFiles, ignoredFiles, fileErrors };
}
