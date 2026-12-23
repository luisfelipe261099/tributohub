import { artigo } from '@/lib/artigo';
import { formatBRL, formatCnpj } from '@/lib/format';

export interface ProductFinding {
  item_code: string;
  ncm: string;
  description: string | null;
  found_cclasstrib: string;
  suggested_cclasstrib: string | null;
  severity: 'ok' | 'atencao' | 'critico';
  issue_message: string | null;
  simple_message: string | null;
  occurrences: number;
  total_value: number;
}

const SEV_LABEL = { ok: 'OK', atencao: 'ATENCAO', critico: 'CRITICO' } as const;

function cell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  // Neutraliza fórmulas (CSV injection) e escapa aspas
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** CSV De-Para (separador ;, UTF-8 com BOM — abre direto no Excel brasileiro). */
export function buildDeParaCsv(rows: ProductFinding[]): string {
  const header = [
    'Codigo_Produto',
    'NCM',
    'Descricao',
    'cClassTrib_Atual',
    'cClassTrib_Sugerido',
    'Acao',
    'Severidade',
    'Ocorrencias',
    'Valor_Total',
    'Motivo',
  ];
  const lines = rows.map((r) =>
    [
      r.item_code,
      r.ncm,
      r.description,
      r.found_cclasstrib || '(vazio)',
      r.suggested_cclasstrib ?? '',
      r.severity === 'ok' ? 'MANTER' : 'ALTERAR',
      SEV_LABEL[r.severity],
      r.occurrences,
      Number(r.total_value).toFixed(2).replace('.', ','),
      r.issue_message,
    ]
      .map(cell)
      .join(';'),
  );
  return '\uFEFF' + [header.map(cell).join(';'), ...lines].join('\r\n');
}

export function buildWhatsappMessage(opts: {
  officeName: string;
  companyName: string;
  findings: ProductFinding[];
  portalUrl: string;
}): string {
  const pending = opts.findings.filter((f) => f.severity !== 'ok');
  const crit = pending.filter((f) => f.severity === 'critico').length;
  if (pending.length === 0) {
    return [
      `Olá! Tudo bem? Aqui é ${artigo(opts.officeName, 'da', 'do')} *${opts.officeName}*.`,
      '',
      `Analisamos as notas fiscais da *${opts.companyName}* e está tudo certo para a Reforma Tributária. 🎉`,
      '',
      `Você pode acompanhar o status por aqui (não precisa de senha):`,
      `🔗 ${opts.portalUrl}`,
    ].join('\n');
  }
  const top = pending.slice(0, 5).map((f) => `• ${f.simple_message ?? f.description}`);
  const more = pending.length > 5 ? [`• …e mais ${pending.length - 5} item(ns) na planilha.`] : [];
  return [
    `Olá! Tudo bem? Aqui é ${artigo(opts.officeName, 'da', 'do')} *${opts.officeName}*.`,
    '',
    `Fizemos uma revisão nas notas fiscais da *${opts.companyName}* para a Reforma Tributária e encontramos *${pending.length} ajuste(s)* no cadastro de produtos${crit ? ` (${crit} urgente${crit > 1 ? 's' : ''})` : ''}:`,
    '',
    ...top,
    ...more,
    '',
    'Deixamos tudo pronto no seu portal (não precisa de senha). Lá tem a planilha para passar ao suporte do seu sistema:',
    `🔗 ${opts.portalUrl}`,
    '',
    'Qualquer dúvida, é só chamar aqui!',
  ].join('\n');
}

export function radarSummary(b2bPercent: number | null, threshold: number) {
  const pct = b2bPercent ?? 0;
  return {
    pct,
    isOpportunity: pct > threshold,
    headline:
      pct > threshold
        ? `${pct.toLocaleString('pt-BR')}% do faturamento vai para empresas (PJ)`
        : `${pct.toLocaleString('pt-BR')}% do faturamento vai para empresas (PJ), abaixo do limite de ${threshold}%`,
  };
}

export { formatBRL, formatCnpj };
