import type { AuditCheck, ItemFinding, ParsedDocument, ParsedItem, Severity, TaxRule } from '../types';

const SEV_RANK: Record<Severity, number> = { ok: 0, atencao: 1, critico: 2 };

export function worst(a: Severity, b: Severity): Severity {
  return SEV_RANK[a] >= SEV_RANK[b] ? a : b;
}

/**
 * Índice de regras para busca por "maior prefixo".
 * Regras do escritório têm prioridade sobre as globais quando o prefixo empata.
 */
export class RuleIndex {
  private byType: Record<'NCM' | 'NBS', TaxRule[]> = { NCM: [], NBS: [] };

  constructor(rules: TaxRule[]) {
    for (const r of rules) this.byType[r.code_type]?.push(r);
    for (const k of ['NCM', 'NBS'] as const) {
      this.byType[k].sort(
        (a, b) =>
          b.ncm_prefix.length - a.ncm_prefix.length ||
          Number(b.office_id !== null) - Number(a.office_id !== null),
      );
    }
  }

  match(type: 'NCM' | 'NBS', code: string | null): TaxRule | null {
    const list = this.byType[type];
    const c = code ?? '';
    return list.find((r) => c.startsWith(r.ncm_prefix)) ?? null;
  }
}

/** CFOPs que representam faturamento (vendas e prestação). Devoluções, remessas e transferências ficam fora. */
export function isRevenueCfop(cfop: string | null, docType: ParsedDocument['docType']): boolean {
  if (docType === 'NFSE') return true;
  if (!cfop || cfop.length !== 4) return false;
  const [d0, d1, d2, d3] = cfop;
  if (!'567'.includes(d0)) return false;
  const group = d1;
  const n = Number(`${d2}${d3}`);
  if (group === '1') return n >= 1 && n <= 24; // 5.101–5.124 vendas
  if (group === '4') return n >= 1 && n <= 5; // 5.401–5.405 vendas com ST
  if (group === '9' && n === 33) return true; // 5.933 prestação de serviço tributado pelo ISS
  return false;
}

function fill(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
}

export class Validator {
  private checks: Map<string, AuditCheck>;
  constructor(private rules: RuleIndex, checks: AuditCheck[]) {
    this.checks = new Map(checks.map((c) => [c.code, c]));
  }

  validateItem(item: ParsedItem, docType: ParsedDocument['docType'], catalogNcm?: string | null): ItemFinding {
    const codes: string[] = [];
    const isService = docType === 'NFSE';
    const code = isService ? item.nbs : item.ncm;

    if (!isService) {
      if (!code || !/^\d{8}$/.test(code)) codes.push('NCM_INVALID');
      // Muitos NCMs válidos terminam em 0000 (ex.: 0409.00.00 mel); genérico é só o "zerado"
      else if (code === '00000000' || code.endsWith('000000')) codes.push('NCM_GENERIC');
    }

    if (!isService && catalogNcm && code && catalogNcm !== code) codes.push('NCM_CATALOG_DIVERGENT');

    const rule = this.rules.match(isService ? 'NBS' : 'NCM', code);
    const expected = rule?.expected_cclasstrib ?? null;
    const found = item.ibscbs?.cClassTrib ?? null;

    if (!item.ibscbs) {
      codes.push('IBSCBS_MISSING');
    } else if (!found) {
      codes.push('CCLASSTRIB_MISSING');
    } else {
      if (item.ibscbs.cst && item.ibscbs.cst !== found.slice(0, 3)) codes.push('CST_MISMATCH');
      if (expected && found !== expected) {
        // Regra padrão (prefixo vazio) não sabe de benefícios específicos: vira alerta, não erro.
        if (rule && rule.ncm_prefix === '' && found !== '000001') codes.push('BENEFIT_UNVERIFIED');
        else codes.push('CCLASSTRIB_MISMATCH');
      }
    }

    const active = codes.filter((c) => this.checks.has(c));
    const finalCodes = active.length ? active : ['OK'];

    let severity: Severity = 'ok';
    for (const c of finalCodes) severity = worst(severity, this.checks.get(c)?.severity ?? 'ok');

    // A mensagem principal vem da verificação mais grave
    const main = finalCodes
      .map((c) => this.checks.get(c))
      .filter((c): c is AuditCheck => Boolean(c))
      .sort((a, b) => SEV_RANK[b.severity] - SEV_RANK[a.severity])[0];

    const vars = {
      ncm: code ?? '(vazio)',
      encontrado: found ?? '(vazio)',
      sugerido: expected ?? '(sem regra)',
      descricao: item.description ?? 'produto',
    };

    let technical = main ? fill(main.technical_msg, vars) : 'OK';
    if (rule?.also_selective_tax) technical += ' Produto sujeito também ao Imposto Seletivo.';

    return {
      severity,
      checkCodes: finalCodes,
      suggestedCClassTrib: expected,
      ruleId: rule?.id ?? null,
      issueMessage: technical,
      simpleMessage: main ? fill(main.simple_msg, vars) : 'Tudo certo com este produto.',
    };
  }
}
