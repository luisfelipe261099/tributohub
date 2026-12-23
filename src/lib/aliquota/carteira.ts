/** Junta extrato (ou linha digitada), regra e mês, e devolve o que o contador precisa ver de cada cliente. */
import { aliquotaDaNota, LIMITE, receitaDaJanela, SUBLIMITE, TABELA_2027, type Aliquota, type Anexo, type Mes, type Receita12 } from './calculo';
import { ATIVIDADES, type CodigoAtividade, type Extrato } from './extrato';
import type { LinhaLista } from './lista';

export interface Cliente {
  id: string;
  nome: string;
  cnpj: string | null;
  origem: 'extrato' | 'lista' | 'exemplo';
  /** mês a mês (extrato) */
  receitas?: Record<Mes, number>;
  folhas?: Record<Mes, number>;
  abertura?: Mes | null;
  pa?: Mes;
  leituraDiverge?: boolean;
  /** valor único (lista digitada) */
  receita12?: number;
  atividades: { codigo: CodigoAtividade; receita: number }[];
  /** Anexo V escolhido à mão, sem folha para calcular o fator r */
  anexoV?: boolean;
  industria: boolean;
  /** recolhe CBS e IBS por fora do DAS */
  porFora: boolean;
}

export interface LinhaAliquota {
  codigo: CodigoAtividade;
  nome: string;
  aliquota: Aliquota;
}

export interface Aviso {
  tipo: 'bom' | 'atencao' | 'conferir';
  texto: string;
}

export interface Resultado {
  cliente: Cliente;
  receita: Receita12;
  fatorR: number | null;
  linhas: LinhaAliquota[];
  avisos: Aviso[];
  previa: boolean;
}

export const pct = (n: number, casas = 4) => n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
export const reais = (n: number, casas = 0) => `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}`;

const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'com']);
const MAIUSCULAS = new Set(['ME', 'EPP', 'S/A', 'SA', 'EIRELI', 'MEI', 'II', 'III', 'TI', 'RH', 'CIA']);
/** PADARIA CENTRAL LTDA → Padaria Central Ltda */
export function nomeProprio(s: string): string {
  if (s !== s.toUpperCase()) return s.trim();
  return s
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((p, i) => {
      if (MAIUSCULAS.has(p.toUpperCase())) return p.toUpperCase();
      if (i > 0 && MINUSCULAS.has(p)) return p;
      return p.charAt(0).toUpperCase() + p.slice(1);
    })
    .join(' ');
}

let seq = 0;
const novoId = () => `c${Date.now().toString(36)}${(seq++).toString(36)}`;

export function clienteDoExtrato(e: Extrato): Cliente {
  const anteriores = Object.entries(e.receitas).filter(([m]) => m < e.pa).reduce((a, [, v]) => a + v, 0);
  return {
    id: novoId(),
    nome: nomeProprio(e.nome),
    cnpj: e.cnpj,
    origem: 'extrato',
    receitas: e.receitas,
    folhas: e.folhas,
    abertura: e.abertura,
    pa: e.pa,
    leituraDiverge: e.rbt12Impresso !== null && Math.abs(anteriores - e.rbt12Impresso) > 1,
    atividades: e.atividades,
    industria: e.industria,
    porFora: false,
  };
}

const CODIGO_DO_ANEXO: Record<Anexo, CodigoAtividade> = { I: '01', II: '03', III: '07', IV: '14', V: '09' };

export function clienteDaLista(l: LinhaLista): Cliente {
  return {
    id: novoId(),
    nome: nomeProprio(l.nome),
    cnpj: l.cnpj,
    origem: 'lista',
    receita12: l.receita12,
    atividades: [{ codigo: CODIGO_DO_ANEXO[l.anexo], receita: 0 }],
    anexoV: l.anexo === 'V',
    industria: l.industria,
    porFora: false,
  };
}

function fatorR(c: Cliente, receita: Receita12): number | null {
  if (!c.folhas || !c.receitas) return null;
  const meses = receita.meses.filter((m) => m in c.folhas!);
  if (!meses.length) return null;
  const folha = meses.reduce((a, m) => a + c.folhas![m]!, 0);
  const venda = meses.reduce((a, m) => a + (c.receitas![m] ?? 0), 0);
  return venda > 0 ? folha / venda : null;
}

/** Alíquota do DAS da indústria em 2026 (Anexo II até a 5ª faixa é igual nas duas tabelas). */
function dasIndustria2026(rbt12: number): number | null {
  const x = TABELA_2027.II.slice(0, 5).find((y) => rbt12 <= y.ate);
  if (!x) return null;
  return rbt12 > 0 ? ((rbt12 * x.nominal) / 10_000 - x.deduzir) / rbt12 * 100 : x.nominal / 100;
}

export function calcular(cliente: Cliente, mes: Mes): Resultado {
  const receita: Receita12 =
    cliente.receitas && Object.keys(cliente.receitas).length
      ? receitaDaJanela(mes, cliente.receitas, cliente.abertura)!
      : { valor: cliente.receita12 ?? 0, meses: [], faltam: [], previa: false, inicio: false };
  const r = fatorR(cliente, receita);
  const avisos: Aviso[] = [];
  const lista = cliente.atividades.length ? cliente.atividades : [{ codigo: '01' as CodigoAtividade, receita: 0 }];

  const linhas = lista.map(({ codigo }): LinhaAliquota => {
    const a = ATIVIDADES[codigo];
    const anexo: Anexo = codigo === '09' ? (cliente.anexoV || r === null || r < 0.28 ? 'V' : 'III') : a.anexo;
    return { codigo, nome: a.nome, aliquota: aliquotaDaNota(anexo, receita.valor, a.iss) };
  });

  if (cliente.leituraDiverge) avisos.push({ tipo: 'conferir', texto: 'A soma dos meses não bate com o total impresso no extrato. Confira antes de enviar.' });
  if (!cliente.atividades.length) avisos.push({ tipo: 'conferir', texto: 'Não identifiquei a atividade neste extrato. Usei venda de produtos: confira.' });

  if (cliente.industria && !cliente.porFora) {
    const antes = dasIndustria2026(receita.valor);
    const depois = linhas.find((l) => l.codigo === '01')?.aliquota.efetiva;
    avisos.push({
      tipo: 'bom',
      texto:
        antes !== null && depois !== undefined && depois < antes
          ? `Indústria: sai do Anexo II e vai para o Anexo I em 2027. A alíquota do DAS cai de ${pct(antes, 2)}% para ${pct(depois, 2)}%, salvo produto que continuar com IPI.`
          : 'Indústria: sai do Anexo II e vai para o Anexo I em 2027, salvo produto que continuar com IPI.',
    });
  }
  if (linhas.some((l) => l.codigo === '09')) {
    if (r === null) avisos.push({ tipo: 'conferir', texto: 'Sem a folha de pagamento não dá para calcular o fator r. Usei o Anexo V.' });
    else if (r >= 0.25 && r < 0.31)
      avisos.push({ tipo: 'atencao', texto: `Fator r em ${pct(r * 100, 1)}%, perto do limite de 28%. ${r >= 0.28 ? 'Se cair, vai para o Anexo V' : 'Se passar, vai para o Anexo III'} e a alíquota da nota muda.` });
  }
  if (receita.valor > LIMITE) avisos.push({ tipo: 'atencao', texto: 'Receita acima de R$ 4,8 milhões em 12 meses. Confira se continua no Simples.' });
  else if (receita.valor > SUBLIMITE) avisos.push({ tipo: 'atencao', texto: 'Passou de R$ 3,6 milhões em 12 meses: o IBS sai do DAS. Confira também ICMS e ISS.' });
  else if (receita.valor > SUBLIMITE * 0.9) avisos.push({ tipo: 'atencao', texto: `Faltam ${reais(SUBLIMITE - receita.valor)} para o sublimite de R$ 3,6 milhões.` });
  if (receita.inicio) avisos.push({ tipo: 'conferir', texto: 'Empresa com menos de 12 meses: usei a média mensal × 12. Confira a regra de início de atividade.' });

  return { cliente, receita, fatorR: r, linhas, avisos, previa: receita.previa };
}

/** Carteira fictícia para mostrar a tela antes de o contador subir os extratos. */
export function carteiraExemplo(): Cliente[] {
  const base = (id: string, nome: string, receita12: number, codigo: CodigoAtividade, extra: Partial<Cliente> = {}): Cliente => ({
    id: `ex-${id}`,
    nome,
    cnpj: null,
    origem: 'exemplo',
    receita12,
    atividades: [{ codigo, receita: 0 }],
    industria: false,
    porFora: false,
    ...extra,
  });
  return [
    base('padaria', 'Padaria Sol Nascente', 1_200_000, '01'),
    base('metal', 'Metalúrgica Aurora', 2_400_000, '01', { industria: true }),
    base('auto', 'Auto Center União', 1_140_000, '01', { atividades: [{ codigo: '01', receita: 2 }, { codigo: '07', receita: 1 }] }),
    base('reforma', 'Reformas Horizonte', 880_000, '13'),
    base('distrib', 'Distribuidora Serra', 3_750_000, '01'),
  ];
}
