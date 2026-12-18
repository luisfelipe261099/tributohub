export type DocType = 'NFE' | 'NFCE' | 'NFSE';
export type RecipientType = 'PJ' | 'PF' | 'EXTERIOR' | 'NAO_IDENTIFICADO';
export type Severity = 'ok' | 'atencao' | 'critico';
export type Semaphore = 'verde' | 'amarelo' | 'vermelho' | 'sem_dados';
export type TaxRegime = 'simples_nacional' | 'lucro_presumido' | 'lucro_real' | 'mei';

/** Um item (linha) extraído de um XML fiscal, já normalizado. */
export interface ParsedItem {
  itemNumber: number;
  itemCode: string | null;
  description: string | null;
  ncm: string | null; // NF-e
  nbs: string | null; // NFS-e
  cfop: string | null;
  totalValue: number;
  /** null = o grupo IBSCBS não existe no item */
  ibscbs: { cst: string | null; cClassTrib: string | null } | null;
}

export interface ParsedDocument {
  docType: DocType;
  key: string; // chave de acesso (44 dígitos) ou id da NFS-e
  issueDate: string | null; // YYYY-MM-DD
  emitterCnpj: string | null;
  /** CRT do emitente (NF-e): 1 Simples, 2 Simples excesso sublimite, 3 Regime normal, 4 MEI */
  emitterCrt: string | null;
  emitterName: string | null;
  recipientDoc: string | null;
  recipientType: RecipientType;
  /** indFinal=1 (consumidor final), quando informado */
  finalConsumer: boolean | null;
  items: ParsedItem[];
}

export type ParseResult =
  | { ok: true; doc: ParsedDocument }
  | { ok: false; error: string; ignored?: boolean };

/** Linha da tabela tax_rules */
export interface TaxRule {
  id: string;
  office_id: string | null;
  code_type: 'NCM' | 'NBS';
  ncm_prefix: string;
  expected_cclasstrib: string;
  rate_type: string;
  description: string;
  also_selective_tax: boolean;
}

/** Linha da tabela audit_checks */
export interface AuditCheck {
  code: string;
  severity: Severity;
  title: string;
  technical_msg: string;
  simple_msg: string;
}

export interface ItemFinding {
  severity: Severity;
  checkCodes: string[];
  suggestedCClassTrib: string | null;
  ruleId: string | null;
  issueMessage: string;
  simpleMessage: string;
}
