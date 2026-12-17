/**
 * Planilha opcional de produtos (.csv): colunas codigo, descricao, ncm (cabeçalho obrigatório).
 * Aceita ; ou , como separador. Retorna mapa codigo -> NCM (8 dígitos).
 */
export function parseProductCatalog(text: string): { catalog: Map<string, string>; error?: string } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { catalog: new Map(), error: 'Planilha vazia' };
  const sep = (lines[0]!.match(/;/g)?.length ?? 0) >= (lines[0]!.match(/,/g)?.length ?? 0) ? ';' : ',';
  const split = (l: string) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, '').replace(/""/g, '"'));
  const head = split(lines[0]!).map((h) => h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  const iCode = head.findIndex((h) => ['codigo', 'cod', 'codigo_produto', 'cprod', 'sku'].includes(h));
  const iNcm = head.findIndex((h) => h === 'ncm');
  if (iCode < 0 || iNcm < 0) return { catalog: new Map(), error: 'A planilha precisa das colunas "codigo" e "ncm"' };
  const catalog = new Map<string, string>();
  for (const l of lines.slice(1)) {
    const cols = split(l);
    const code = cols[iCode];
    const ncm = (cols[iNcm] ?? '').replace(/\D/g, '');
    if (code && ncm.length === 8) catalog.set(code, ncm);
  }
  return { catalog };
}
