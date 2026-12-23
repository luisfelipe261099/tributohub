/** Lê linhas coladas de uma planilha: nome, CNPJ, anexo ou atividade e receita de 12 meses, em qualquer ordem. */
import type { Anexo } from './calculo';

export interface LinhaLista {
  nome: string;
  cnpj: string | null;
  anexo: Anexo;
  /** true quando a linha diz que é indústria */
  industria: boolean;
  receita12: number;
}

const CNPJ = /\b[0-9A-Z]{2}\.?[0-9A-Z]{3}\.?[0-9A-Z]{3}\/?[0-9A-Z]{4}-?\d{2}\b/;

function dinheiro(s: string): number | null {
  const x = s.replace(/r\$|\s/gi, '');
  if (!/^\d[\d.,]*$/.test(x)) return null;
  // 1.200.000,00 | 1,200,000.00 | 1200000 | 1.200.000
  const br = /,\d{1,2}$/.test(x) || (/\.\d{3}(\.|$)/.test(x) && !/,/.test(x));
  const n = Number(br ? x.replace(/\./g, '').replace(',', '.') : x.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function anexoDe(s: string): { anexo: Anexo; industria: boolean } | null {
  const x = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const romano = /^(?:anexo\s*)?(iii|ii|iv|i|v|[1-5])$/.exec(x);
  if (romano) {
    const a = ({ '1': 'I', '2': 'II', '3': 'III', '4': 'IV', '5': 'V' } as Record<string, Anexo>)[romano[1]!] ?? (romano[1]!.toUpperCase() as Anexo);
    // Anexo II de 2026 é indústria: em 2027 vai para o Anexo I
    return a === 'II' ? { anexo: 'I', industria: true } : { anexo: a, industria: false };
  }
  // só palavras sozinhas: "Loja da Ana" é nome, "comércio" é atividade
  if (/^(industria|industrial|fabrica)$/.test(x)) return { anexo: 'I', industria: true };
  if (/^(comercio|comercial|revenda|produtos?|varejo|atacado)$/.test(x)) return { anexo: 'I', industria: false };
  if (/^(obras?|construcao|construcao civil|limpeza|vigilancia|advocacia)$/.test(x)) return { anexo: 'IV', industria: false };
  if (/^(servicos?|servico em geral|servicos em geral)$/.test(x)) return { anexo: 'III', industria: false };
  return null;
}

export function lerLista(texto: string): { linhas: LinhaLista[]; ignoradas: string[] } {
  const linhas: LinhaLista[] = [];
  const ignoradas: string[] = [];
  for (const crua of texto.split(/\r?\n/)) {
    const linha = crua.trim();
    if (!linha) continue;
    const cel = (/\t/.test(linha) ? linha.split('\t') : /;/.test(linha) ? linha.split(';') : linha.split(/\s{2,}|\s*\|\s*/)).map((x) => x.trim()).filter(Boolean);
    let cnpj: string | null = null;
    let anexo: { anexo: Anexo; industria: boolean } | null = null;
    let receita: number | null = null;
    const resto: string[] = [];
    for (const x of cel) {
      if (!cnpj && CNPJ.test(x)) {
        cnpj = CNPJ.exec(x)![0].replace(/[^0-9A-Z]/g, '');
        const sobra = x.replace(CNPJ, '').trim();
        if (sobra) resto.push(sobra);
        continue;
      }
      const a: { anexo: Anexo; industria: boolean } | null = anexo ? null : anexoDe(x);
      if (a) {
        anexo = a;
        continue;
      }
      const v = dinheiro(x);
      if (v !== null && (receita === null || v > receita)) {
        receita = v;
        continue;
      }
      if (v === null) resto.push(x);
    }
    const nome = resto.sort((a, b) => b.length - a.length)[0] ?? (cnpj ? `CNPJ ${cnpj}` : '');
    if (!nome || receita === null) {
      ignoradas.push(linha.slice(0, 80));
      continue;
    }
    linhas.push({ nome: nome.slice(0, 90), cnpj, anexo: anexo?.anexo ?? 'I', industria: anexo?.industria ?? false, receita12: receita });
  }
  return { linhas, ignoradas };
}
