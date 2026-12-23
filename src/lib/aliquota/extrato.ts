/**
 * Lê o texto do "Extrato do Simples Nacional" (PGDAS-D) e devolve só o que a conta precisa.
 * Roda no navegador: o PDF do cliente não sai do aparelho do contador.
 * Atividades: de-para oficial 2026 → 2027 (Documentação de Apoio ao PGDAS-D 2027, 11/12/2026).
 */
import type { Anexo, Mes } from './calculo';

/** Código oficial da atividade (campo cAtivSN da nota). */
export type CodigoAtividade = '01' | '03' | '05' | '07' | '08' | '09' | '10' | '11' | '12' | '13' | '14';

export const ATIVIDADES: Record<CodigoAtividade, { nome: string; anexo: Anexo; iss: boolean }> = {
  '01': { nome: 'Venda de produtos', anexo: 'I', iss: false },
  '03': { nome: 'Indústria com IPI mantido (Zona Franca)', anexo: 'II', iss: false },
  '05': { nome: 'Transporte entre cidades e comunicação', anexo: 'III', iss: false },
  '07': { nome: 'Serviços do Anexo III', anexo: 'III', iss: true },
  '08': { nome: 'Serviços contábeis com ISS fixo', anexo: 'III', iss: false },
  '09': { nome: 'Serviços com fator r', anexo: 'III', iss: true },
  '10': { nome: 'Transporte municipal de passageiros', anexo: 'III', iss: true },
  '11': { nome: 'Locação de bens móveis', anexo: 'III', iss: false },
  '12': { nome: 'Construção civil do Anexo III', anexo: 'III', iss: true },
  '13': { nome: 'Construção civil do Anexo IV', anexo: 'IV', iss: true },
  '14': { nome: 'Serviços do Anexo IV', anexo: 'IV', iss: true },
};

export interface Extrato {
  nome: string;
  cnpj: string | null;
  /** período de apuração do extrato */
  pa: Mes;
  /** receita do mercado interno por mês: os 12 anteriores e o próprio PA */
  receitas: Record<Mes, number>;
  /** folha por mês, quando a atividade usa o fator r */
  folhas: Record<Mes, number>;
  abertura: Mes | null;
  atividades: { codigo: CodigoAtividade; receita: number }[];
  /** vendia produto próprio (Anexo II até 2026): muda para o Anexo I em 2027 */
  industria: boolean;
  /** RBT12 impresso no extrato, para conferir a leitura */
  rbt12Impresso: number | null;
}

export class ErroLeitura extends Error {}

const V = '(\\d{1,3}(?:\\.\\d{3})*,\\d{2})';
const valor = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));

/** Tira acentos mantendo o mesmo comprimento, para casar padrões e recortar o texto original. */
function semAcento(s: string): string {
  let out = '';
  for (const c of s) out += c.length > 1 ? c : (c.normalize('NFD')[0] ?? c);
  return out;
}

function pares(trecho: string): Record<Mes, number> {
  const out: Record<Mes, number> = {};
  const re = new RegExp(`(0[1-9]|1[0-2])\\/(20\\d{2})\\s*:?\\s*(?:R\\$\\s*)?${V}`, 'g');
  for (let m; (m = re.exec(trecho)); ) out[`${m[2]}-${m[1]}`] = valor(m[3]!);
  if (Object.keys(out).length) return out;
  // alguns leitores de PDF entregam a linha dos meses e, embaixo, a linha dos valores
  const meses = [...trecho.matchAll(/(0[1-9]|1[0-2])\/(20\d{2})/g)].map((m) => `${m[2]}-${m[1]}`);
  const valores = [...trecho.matchAll(new RegExp(V, 'g'))].map((m) => valor(m[1]!));
  if (meses.length && meses.length === valores.length) meses.forEach((k, i) => (out[k] = valores[i]!));
  return out;
}

function trecho(t: string, inicio: RegExp, fim: RegExp): string {
  const a = inicio.exec(t);
  if (!a) return '';
  const resto = t.slice(a.index + a[0].length);
  const b = fim.exec(resto);
  return b ? resto.slice(0, b.index) : resto.slice(0, 1500);
}

const PADROES: { re: RegExp; codigo: CodigoAtividade; industria?: boolean }[] = [
  { re: /industrializacao incentivada na zona franca/g, codigo: '03' },
  { re: /venda de mercadorias industrializadas pelo contribuinte,? exceto/g, codigo: '01', industria: true },
  { re: /revenda de mercadorias,? (?:exceto|venda)/g, codigo: '01' },
  { re: /locacao de bens moveis(?:,? exceto| e operacoes)/g, codigo: '11' },
  { re: /servicos contabeis autorizados/g, codigo: '08' },
  { re: /(?:nao )?sujeitos ao fator/g, codigo: '09' },
  { re: /construcao civil[^]{0,170}?anexo iii\b/g, codigo: '12' },
  { re: /construcao civil[^]{0,170}?anexo iv\b/g, codigo: '13' },
  { re: /transporte (?:coletivo )?municipal rodoviario/g, codigo: '10' },
  { re: /(?:transporte|comunicacao) (?:sem|com) substituicao tributaria de icms|servicos de transporte intermunicipal e interestadual de carga ou/g, codigo: '05' },
  { re: /(?:nao sujeitos ao fator[^]{0,12}?e tributados|tributados exclusivamente) pelo anexo iii\b/g, codigo: '07' },
  { re: /sujeitos ao anexo iv\b|incidencia simultanea de ipi e de iss,? exceto/g, codigo: '14' },
];

export function lerExtrato(bruto: string): Extrato {
  const texto = bruto.normalize('NFC').replace(/[ \t\u00a0]+/g, ' ');
  const t = semAcento(texto);
  if (!/simples nacional|pgdas/i.test(t)) throw new ErroLeitura('Este arquivo não parece ser um extrato do Simples Nacional.');

  const pa = /Periodo\s+de\s+Apuracao(?:\s*\(PA\))?\s*:?\s*(?:\d{2}\/)?(0[1-9]|1[0-2])\/(20\d{2})/i.exec(t);
  if (!pa) throw new ErroLeitura('Não achei o período de apuração. Use o PDF do extrato, não o recibo nem o DAS.');
  const mesPa = `${pa[2]}-${pa[1]}`;

  const receitas = pares(trecho(t, /2\.2\.1\s*\)?\s*Mercado\s+Interno|Receitas\s+Brutas\s+Anteriores[^]{0,20}?Mercado\s+Interno/i, /2\.2\.2|Mercado\s+Externo|2\.3\s*\)/i));
  const rpa = new RegExp(`Receita\\s+Bruta\\s+do\\s+PA\\s*(?:\\(RPA\\))?\\s*-?\\s*(?:Competencia|Caixa)?\\s*:?\\s*${V}`, 'i').exec(t);
  if (rpa) receitas[mesPa] = valor(rpa[1]!);
  const impresso = new RegExp(`anteriores\\s+ao\\s+PA\\s*(?:\\(RBT12\\))?\\s*:?\\s*${V}`, 'i').exec(t);
  const rbt12Impresso = impresso ? valor(impresso[1]!) : null;
  if (Object.keys(receitas).length < 2 && rbt12Impresso === null) throw new ErroLeitura('Não achei a receita dos meses anteriores neste PDF.');
  // extrato sem a lista mês a mês: espalha o total para ter uma prévia
  if (Object.keys(receitas).length < 2 && rbt12Impresso !== null) {
    const [a, m] = mesPa.split('-').map(Number) as [number, number];
    for (let i = 1; i <= 12; i++) {
      const n = a * 12 + (m - 1) - i;
      receitas[`${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`] = Math.round((rbt12Impresso / 12) * 100) / 100;
    }
  }

  const n = /Nome\s+(?:Empresarial|da\s+Empresa)\s*:?\s*([^\n]{2,140}?)\s*(?=Data\s+de\s+[Aa]bertura|CNPJ|Regime\s+de|Optante|Numero\s+d|Periodo|\n|$)/i.exec(t);
  const nome = n ? texto.slice(n.index + n[0].indexOf(n[1]!), n.index + n[0].indexOf(n[1]!) + n[1]!.length).trim() : 'Cliente sem nome';
  const c = /CNPJ(?:\s+(?:da\s+)?(?:Matriz|Basico|Estabelecimento))?\s*:?\s*([0-9A-Z]{2}\.?[0-9A-Z]{3}\.?[0-9A-Z]{3}(?:\/?[0-9A-Z]{4}-?\d{2})?)/.exec(t);
  const ab = /Data\s+de\s+abertura(?:\s+no\s+CNPJ)?\s*:?\s*\d{2}\/(\d{2})\/(\d{4})/i.exec(t);

  // atividades com a receita informada logo depois
  const baixo = t.toLowerCase().replace(/\n/g, ' ');
  const inicioAtiv = Math.max(0, baixo.indexOf('valor do debito por tributo para a atividade'));
  const achados: { em: number; codigo: CodigoAtividade; industria: boolean }[] = [];
  for (const p of PADROES)
    for (const m of baixo.slice(inicioAtiv).matchAll(p.re)) {
      if (m[0].startsWith('nao sujeitos') && p.codigo === '09') continue;
      const em = m.index + inicioAtiv;
      // exportação não tem CBS nem IBS
      const antes = baixo.slice(Math.max(0, em - 110), em);
      const ext = antes.lastIndexOf('para o exterior');
      if (ext >= 0 && !antes.slice(Math.max(0, ext - 7), ext).includes('exceto') && !/receita bruta informada/.test(antes.slice(ext))) continue;
      achados.push({ em, codigo: p.codigo, industria: Boolean(p.industria) });
    }
  achados.sort((a, b) => a.em - b.em);
  const soma = new Map<CodigoAtividade, number>();
  let industria = false;
  achados.forEach((a, i) => {
    const ate = achados[i + 1]?.em ?? baixo.length;
    const r = new RegExp(`receita bruta informada\\s*:?\\s*(?:r\\$)?\\s*${V}`).exec(baixo.slice(a.em, ate));
    // o mesmo bloco pode casar com dois padrões: só conta quando tem receita própria
    if (r || achados.length === 1) soma.set(a.codigo, (soma.get(a.codigo) ?? 0) + (r ? valor(r[1]!) : 0));
    if (a.industria) industria = true;
  });
  if (!soma.size) for (const a of achados) soma.set(a.codigo, 0);

  return {
    nome,
    cnpj: c ? c[1]!.replace(/[^0-9A-Z]/g, '') : null,
    pa: mesPa,
    receitas,
    folhas: pares(trecho(t, /2\.3\s*\)?\s*Folha\s+de\s+Salarios/i, /2\.3\.1|2\.4|Fator\s+r/i)),
    abertura: ab ? `${ab[2]}-${ab[1]}` : null,
    atividades: [...soma].map(([codigo, receita]) => ({ codigo, receita })).sort((a, b) => b.receita - a.receita),
    industria,
    rbt12Impresso,
  };
}
